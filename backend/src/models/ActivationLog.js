const mongoose = require('mongoose');

const activationLogSchema = new mongoose.Schema({
  deviceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Device',
    required: true
  },
  paymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment',
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  activationCode: {
    type: String,
    required: true
  },
  activationType: {
    type: String,
    enum: ['mqtt', 'sms', 'both'],
    default: 'both'
  },
  mqttMessage: {
    topic: String,
    payload: Object,
    qos: {
      type: Number,
      default: 1
    },
    sent: {
      type: Boolean,
      default: false
    },
    delivered: {
      type: Boolean,
      default: false
    }
  },
  smsMessage: {
    recipient: String,
    message: String,
    sent: {
      type: Boolean,
      default: false
    },
    delivered: {
      type: Boolean,
      default: false
    },
    provider: String
  },
  durationDays: {
    type: Number,
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'sent', 'delivered', 'failed', 'expired'],
    default: 'pending'
  },
  failureReason: {
    type: String
  },
  retryCount: {
    type: Number,
    default: 0
  },
  maxRetries: {
    type: Number,
    default: 3
  },
  deviceResponse: {
    received: {
      type: Boolean,
      default: false
    },
    responseCode: String,
    responseMessage: String,
    receivedAt: Date
  },
  metadata: {
    ipAddress: String,
    userAgent: String,
    initiatedBy: {
      type: String,
      enum: ['system', 'admin', 'user', 'agent']
    }
  }
}, {
  timestamps: true
});

// Indexes for performance
activationLogSchema.index({ deviceId: 1, createdAt: -1 });
activationLogSchema.index({ paymentId: 1 });
activationLogSchema.index({ userId: 1 });
activationLogSchema.index({ status: 1 });
activationLogSchema.index({ expiresAt: 1 });

// Pre-save hook to generate activation code if not provided
activationLogSchema.pre('save', function(next) {
  if (!this.activationCode) {
    // Generate a unique activation code (e.g., 12-character alphanumeric)
    this.activationCode = this.constructor.generateActivationCode();
  }
  next();
});

// Static method to generate activation code
activationLogSchema.statics.generateActivationCode = function() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excluding similar characters
  let code = '';
  for (let i = 0; i < 12; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Format as XXX-XXX-XXX-XXX
  return `${code.slice(0, 3)}-${code.slice(3, 6)}-${code.slice(6, 9)}-${code.slice(9)}`;
};

// Method to mark as sent
activationLogSchema.methods.markAsSent = async function(mqttSuccess, smsSuccess) {
  if (mqttSuccess !== undefined) {
    this.mqttMessage.sent = mqttSuccess;
  }
  if (smsSuccess !== undefined) {
    this.smsMessage.sent = smsSuccess;
  }
  
  if ((mqttSuccess !== false || smsSuccess !== false)) {
    this.status = 'sent';
  }
  
  await this.save();
  return this;
};

// Method to mark as delivered
activationLogSchema.methods.markAsDelivered = async function() {
  this.status = 'delivered';
  this.mqttMessage.delivered = true;
  this.smsMessage.delivered = true;
  await this.save();
  return this;
};

// Method to mark as failed
activationLogSchema.methods.markAsFailed = async function(reason) {
  this.status = 'failed';
  this.failureReason = reason;
  this.retryCount += 1;
  await this.save();
  return this;
};

// Method to check if can retry
activationLogSchema.methods.canRetry = function() {
  return this.retryCount < this.maxRetries && this.status === 'failed';
};

// Virtual for time remaining
activationLogSchema.virtual('timeRemaining').get(function() {
  const now = new Date();
  const remaining = this.expiresAt - now;
  return remaining > 0 ? remaining : 0;
});

// Virtual for is expired
activationLogSchema.virtual('isExpired').get(function() {
  return new Date() > this.expiresAt;
});

// Static method to find expired activations
activationLogSchema.statics.findExpiredActivations = async function() {
  return this.find({
    expiresAt: { $lte: new Date() },
    status: { $nin: ['expired', 'failed'] }
  });
};

module.exports = mongoose.model('ActivationLog', activationLogSchema);
