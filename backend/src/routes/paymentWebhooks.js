const express = require('express');
const crypto = require('crypto');
const Payment = require('../models/Payment');
const User = require('../models/User');
const Device = require('../models/Device');
const ActivationLog = require('../models/ActivationLog');
const mqttBroker = require('../services/mqttBroker');

const router = express.Router();

// MTN MoMo Webhook Handler
router.post('/mtn', async (req, res) => {
  try {
    const signature = req.headers['x-signature'];
    const payload = req.body;

    // Verify webhook signature (implementation depends on MTN's method)
    // const isValid = verifyMTNSignature(signature, payload);
    // if (!isValid) {
    //   return res.status(401).json({ error: 'Invalid signature' });
    // }

    console.log('MTN MoMo Webhook received:', payload);

    const {
      transactionId,
      status,
      amount,
      currency,
      payer,
      reason
    } = payload;

    // Find pending payment
    let payment = await Payment.findOne({
      $or: [
        { transactionId },
        { providerTransactionId: transactionId }
      ],
      status: { $in: ['pending', 'processing'] }
    }).populate('userId').populate('deviceId');

    if (!payment) {
      console.warn(`Payment not found for transaction: ${transactionId}`);
      return res.status(200).json({ message: 'Payment record not found, but webhook received' });
    }

    // Update payment based on status
    if (status === 'SUCCESSFUL' || status === 'COMPLETED') {
      payment.status = 'completed';
      payment.processedAt = new Date();
      payment.webhookPayload = payload;
      await payment.save();

      // Process device activation
      await processDeviceActivation(payment);

      res.status(200).json({ message: 'Payment processed successfully' });
    } else if (status === 'FAILED' || status === 'CANCELLED') {
      payment.status = 'failed';
      payment.failureReason = reason || 'Payment failed';
      payment.webhookPayload = payload;
      await payment.save();

      res.status(200).json({ message: 'Payment failed' });
    } else {
      payment.status = 'processing';
      payment.webhookPayload = payload;
      await payment.save();

      res.status(200).json({ message: 'Payment processing' });
    }

  } catch (error) {
    console.error('Error processing MTN webhook:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Airtel Money Webhook Handler
router.post('/airtel', async (req, res) => {
  try {
    const signature = req.headers['x-auth-key'];
    const payload = req.body;

    console.log('Airtel Money Webhook received:', payload);

    const {
      reference,
      status,
      amount,
      currency,
      customer,
      completionDate
    } = payload;

    // Find pending payment
    let payment = await Payment.findOne({
      $or: [
        { transactionId: reference },
        { providerTransactionId: reference }
      ],
      status: { $in: ['pending', 'processing'] }
    }).populate('userId').populate('deviceId');

    if (!payment) {
      console.warn(`Payment not found for transaction: ${reference}`);
      return res.status(200).json({ message: 'Payment record not found, but webhook received' });
    }

    // Update payment based on status
    if (status === 'SUCCESS' || status === 'COMPLETED') {
      payment.status = 'completed';
      payment.processedAt = new Date(completionDate || Date.now());
      payment.webhookPayload = payload;
      await payment.save();

      // Process device activation
      await processDeviceActivation(payment);

      res.status(200).json({ message: 'Payment processed successfully' });
    } else if (status === 'FAILED' || status === 'REJECTED') {
      payment.status = 'failed';
      payment.failureReason = 'Payment failed or rejected';
      payment.webhookPayload = payload;
      await payment.save();

      res.status(200).json({ message: 'Payment failed' });
    } else {
      payment.status = 'processing';
      payment.webhookPayload = payload;
      await payment.save();

      res.status(200).json({ message: 'Payment processing' });
    }

  } catch (error) {
    console.error('Error processing Airtel webhook:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// USSD Payment Callback Handler
router.post('/ussd/callback', async (req, res) => {
  try {
    const payload = req.body;
    console.log('USSD Callback received:', payload);

    const {
      sessionId,
      phoneNumber,
      serviceCode,
      transactionId,
      status,
      amount
    } = payload;

    // Find user by phone number
    const user = await User.findOne({ phoneNumber });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Create or update payment
    let payment = await Payment.findOne({ transactionId });
    
    if (!payment) {
      // Create new payment record
      payment = new Payment({
        userId: user._id,
        amount,
        transactionId,
        paymentMethod: 'ussd',
        planType: 'daily', // Default, will be calculated based on amount
        status: status === 'completed' ? 'completed' : 'pending',
        metadata: {
          sessionId,
          serviceCode,
          channel: 'ussd'
        }
      });
      await payment.save();
    }

    if (status === 'completed' && payment.status !== 'completed') {
      payment.status = 'completed';
      payment.processedAt = new Date();
      await payment.save();

      // Get user's active device
      const device = await Device.findOne({ userId: user._id, status: { $ne: 'unlocked' } });
      if (device) {
        payment.deviceId = device._id;
        await payment.save();
        await processDeviceActivation(payment);
      }
    }

    res.status(200).json({ message: 'USSD callback processed' });

  } catch (error) {
    console.error('Error processing USSD callback:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Helper function to process device activation after successful payment
async function processDeviceActivation(payment) {
  try {
    const user = payment.userId;
    const device = payment.deviceId;

    if (!device) {
      console.warn('No device associated with payment');
      return;
    }

    // Calculate duration based on payment amount and plan type
    const daysAdded = Payment.getDaysForPlan(payment.planType, payment.daysAdded);
    const expiresAt = new Date(Date.now() + daysAdded * 24 * 60 * 60 * 1000);

    // Create activation log
    const activationLog = new ActivationLog({
      deviceId: device._id,
      paymentId: payment._id,
      userId: user._id,
      durationDays: daysAdded,
      expiresAt,
      activationType: 'both',
      mqttMessage: {
        topic: `solar/payg/${device.deviceId}/command`
      },
      smsMessage: {
        recipient: user.phoneNumber,
        provider: 'default'
      },
      metadata: {
        initiatedBy: 'system'
      }
    });
    await activationLog.save();

    // Send MQTT unlock command
    try {
      await mqttBroker.unlockDevice(
        device.deviceId,
        activationLog.activationCode,
        daysAdded
      );
      activationLog.mqttMessage.sent = true;
      activationLog.mqttMessage.payload = {
        command: 'unlock',
        activationCode: activationLog.activationCode,
        duration: daysAdded,
        expiresAt: expiresAt.toISOString()
      };
    } catch (mqttError) {
      console.error('MQTT unlock failed:', mqttError);
      activationLog.mqttMessage.sent = false;
    }

    // Send SMS with activation code
    try {
      const smsMessage = `PAYG Solar: Your activation code is ${activationLog.activationCode}. Valid for ${daysAdded} days until ${expiresAt.toLocaleDateString()}. Thank you!`;
      activationLog.smsMessage.message = smsMessage;
      // TODO: Integrate with SMS provider API
      // await sendSMS(user.phoneNumber, smsMessage);
      activationLog.smsMessage.sent = true;
      console.log(`SMS would be sent to ${user.phoneNumber}: ${smsMessage}`);
    } catch (smsError) {
      console.error('SMS sending failed:', smsError);
      activationLog.smsMessage.sent = false;
    }

    // Update device status
    device.status = 'unlocked';
    device.activationHistory.push({
      activationCode: activationLog.activationCode,
      activatedAt: new Date(),
      expiresAt,
      paymentId: payment._id
    });
    await device.save();

    // Update user payment stats
    user.totalPayments += 1;
    await user.save();

    activationLog.status = 'sent';
    await activationLog.save();

    console.log(`Device ${device.deviceId} activated successfully`);

  } catch (error) {
    console.error('Error in device activation process:', error);
    throw error;
  }
}

// Utility function to verify webhook signatures
function verifyMTNSignature(signature, payload) {
  // Implement MTN MoMo signature verification
  // This depends on the specific implementation from MTN
  const secret = process.env.MTN_MOMO_API_KEY;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex');
  
  return signature === expectedSignature;
}

function verifyAirtelSignature(signature, payload) {
  // Implement Airtel Money signature verification
  // This depends on the specific implementation from Airtel
  const publicKey = process.env.AIRTEL_MONEY_PUBLIC_KEY;
  // Implementation depends on Airtel's signature method
  return true; // Placeholder
}

module.exports = router;
