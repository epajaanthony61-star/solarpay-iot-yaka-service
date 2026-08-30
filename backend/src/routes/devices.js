const express = require('express');
const { body, param, query } = require('express-validator');
const User = require('../models/User');
const Device = require('../models/Device');
const Payment = require('../models/Payment');
const YakaConsumption = require('../models/YakaConsumption');
const ActivationLog = require('../models/ActivationLog');
const mqttBroker = require('../services/mqttBroker');

const router = express.Router();

// GET /api/devices - List devices for authenticated user
router.get('/', async (req, res) => {
  try {
    const { status, isOnline, deviceType } = req.query;
    
    const filter = { userId: req.user._id };
    
    if (status) filter.status = status;
    if (isOnline !== undefined) filter.isOnline = isOnline === 'true';
    if (deviceType) filter.deviceType = deviceType;

    const devices = await Device.find(filter).sort('-createdAt');

    res.json({
      success: true,
      count: devices.length,
      data: devices
    });

  } catch (error) {
    console.error('Error fetching devices:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/devices/:id - Get single device
router.get('/:id', [
  param('id').isMongoId().withMessage('Invalid device ID')
], async (req, res) => {
  try {
    const device = await Device.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    res.json({
      success: true,
      data: device
    });

  } catch (error) {
    console.error('Error fetching device:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/devices/:id/status - Get real-time device status
router.get('/:id/status', [
  param('id').isMongoId().withMessage('Invalid device ID')
], async (req, res) => {
  try {
    const device = await Device.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    // Request latest status via MQTT
    await mqttBroker.getStatus(device.deviceId);

    res.json({
      success: true,
      data: {
        deviceId: device.deviceId,
        status: device.status,
        isOnline: device.isOnline,
        batteryLevel: device.batteryLevel,
        powerOutput: device.powerOutput,
        voltage: device.voltage,
        current: device.current,
        lastSeen: device.lastSeen,
        signalStrength: device.signalStrength
      }
    });

  } catch (error) {
    console.error('Error fetching device status:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/devices - Register new device (admin only)
router.post('/', [
  body('deviceId').notEmpty().withMessage('Device ID is required'),
  body('deviceType').isIn(['solar_inverter', 'solar_home_system', 'solar_lantern', 'smart_meter']),
  body('userId').isMongoId().withMessage('Valid user ID is required'),
  body('installationDate').isISO8601().withMessage('Valid installation date is required')
], async (req, res) => {
  try {
    // Check if user exists
    const user = await User.findById(req.body.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if device already exists
    const existingDevice = await Device.findOne({ deviceId: req.body.deviceId });
    if (existingDevice) {
      return res.status(400).json({ error: 'Device already registered' });
    }

    const device = new Device({
      ...req.body,
      mqttTopic: `solar/payg/${req.body.deviceId}`
    });

    await device.save();

    res.status(201).json({
      success: true,
      data: device
    });

  } catch (error) {
    console.error('Error registering device:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/devices/:id/lock - Lock device (admin only)
router.post('/:id/lock', [
  param('id').isMongoId().withMessage('Invalid device ID'),
  body('reason').optional()
], async (req, res) => {
  try {
    const device = await Device.findById(req.params.id).populate('userId');
    
    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    const reason = req.body.reason || 'admin_action';

    // Send MQTT lock command
    await mqttBroker.lockDevice(device.deviceId, reason);

    // Update device status
    device.status = 'locked';
    device.lockHistory.push({
      reason,
      lockedAt: new Date(),
      lockedBy: req.user._id
    });
    await device.save();

    // Log the action
    const latestActivation = await ActivationLog.findOne({
      deviceId: device._id
    }).sort('-createdAt');

    if (latestActivation) {
      latestActivation.status = 'expired';
      await latestActivation.save();
    }

    res.json({
      success: true,
      message: `Device ${device.deviceId} locked successfully`,
      data: device
    });

  } catch (error) {
    console.error('Error locking device:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/devices/:id/unlock - Unlock device (admin only)
router.post('/:id/unlock', [
  param('id').isMongoId().withMessage('Invalid device ID'),
  body('durationDays').isNumeric().withMessage('Duration must be a number')
], async (req, res) => {
  try {
    const device = await Device.findById(req.params.id).populate('userId');
    
    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    const durationDays = parseInt(req.body.durationDays) || 7;
    const activationCode = ActivationLog.generateActivationCode();
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    // Send MQTT unlock command
    await mqttBroker.unlockDevice(device.deviceId, activationCode, durationDays);

    // Update device status
    device.status = 'unlocked';
    device.activationHistory.push({
      activationCode,
      activatedAt: new Date(),
      expiresAt
    });
    await device.save();

    // Create activation log
    const activationLog = new ActivationLog({
      deviceId: device._id,
      paymentId: null, // Admin override
      userId: device.userId._id,
      activationCode,
      durationDays,
      expiresAt,
      activationType: 'mqtt',
      metadata: {
        initiatedBy: 'admin'
      }
    });
    await activationLog.save();

    res.json({
      success: true,
      message: `Device ${device.deviceId} unlocked successfully`,
      data: {
        device,
        activationCode,
        expiresAt
      }
    });

  } catch (error) {
    console.error('Error unlocking device:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/devices/stats - Get device statistics
router.get('/stats/overview', async (req, res) => {
  try {
    const stats = await Device.aggregate([
      {
        $match: { userId: req.user._id }
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);

    const totalDevices = await Device.countDocuments({ userId: req.user._id });
    const onlineDevices = await Device.countDocuments({ 
      userId: req.user._id, 
      isOnline: true 
    });

    res.json({
      success: true,
      data: {
        totalDevices,
        onlineDevices,
        offlineDevices: totalDevices - onlineDevices,
        byStatus: stats.reduce((acc, stat) => {
          acc[stat._id] = stat.count;
          return acc;
        }, {})
      }
    });

  } catch (error) {
    console.error('Error fetching device stats:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
