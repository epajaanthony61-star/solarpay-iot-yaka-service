const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema({
  deviceId: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  deviceType: {
    type: String,
    enum: ['solar_inverter', 'solar_home_system', 'solar_lantern', 'smart_meter'],
    required: true
  },
  manufacturer: {
    type: String,
    default: 'Generic'
  },
  model: {
    type: String
  },
  serialNumber: {
    type: String,
    unique: true,
    sparse: true
  },
  status: {
    type: String,
    enum: ['locked', 'unlocked', 'maintenance', 'offline', 'tampered'],
    default: 'locked'
  },
  mqttTopic: {
    type: String,
    required: true
  },
  firmwareVersion: {
    type: String,
    default: '1.0.0'
  },
  lastSeen: {
    type: Date
  },
  batteryLevel: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  powerOutput: {
    type: Number, // in Watts
    default: 0
  },
  voltage: {
    type: Number, // in Volts
    default: 0
  },
  current: {
    type: Number, // in Amps
    default: 0
  },
  totalEnergyGenerated: {
    type: Number, // in kWh
    default: 0
  },
  installationDate: {
    type: Date,
    required: true
  },
  installationLocation: {
    latitude: Number,
    longitude: Number,
    address: String
  },
  activationHistory: [{
    activationCode: String,
    activatedAt: Date,
    expiresAt: Date,
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment'
    }
  }],
  lockHistory: [{
    reason: String,
    lockedAt: Date,
    lockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  }],
  maintenanceSchedule: {
    nextMaintenance: Date,
    lastMaintenance: Date,
    maintenanceCount: {
      type: Number,
      default: 0
    }
  },
  isOnline: {
    type: Boolean,
    default: false
  },
  signalStrength: {
    type: Number, // RSSI in dBm
    default: 0
  }
}, {
  timestamps: true
});

// Indexes for performance
deviceSchema.index({ deviceId: 1 });
deviceSchema.index({ userId: 1 });
deviceSchema.index({ status: 1 });
deviceSchema.index({ isOnline: 1 });
deviceSchema.index({ lastSeen: -1 });

// Virtual for device age
deviceSchema.virtual('ageInDays').get(function() {
  const now = new Date();
  const installed = this.installationDate;
  return Math.floor((now - installed) / (1000 * 60 * 60 * 24));
});

// Method to check if device is expired
deviceSchema.methods.isSubscriptionExpired = function() {
  const lastActivation = this.activationHistory[this.activationHistory.length - 1];
  if (!lastActivation) return true;
  
  const now = new Date();
  return now > new Date(lastActivation.expiresAt);
};

// Pre-save hook to update MQTT topic
deviceSchema.pre('save', function(next) {
  if (!this.mqttTopic) {
    this.mqttTopic = `solar/payg/${this.deviceId}`;
  }
  next();
});

module.exports = mongoose.model('Device', deviceSchema);
