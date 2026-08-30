const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  deviceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Device'
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  currency: {
    type: String,
    default: 'UGX',
    enum: ['UGX', 'USD']
  },
  paymentMethod: {
    type: String,
    enum: ['mtn_momo', 'airtel_money', 'ussd', 'cash', 'bank_transfer'],
    required: true
  },
  transactionId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  providerTransactionId: {
    type: String,
    trim: true
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled'],
    default: 'pending'
  },
  planType: {
    type: String,
    enum: ['daily', 'weekly', 'monthly', 'custom'],
    required: true
  },
  daysAdded: {
    type: Number,
    default: 1
  },
  description: {
    type: String
  },
  webhookPayload: {
    type: Object,
    default: {}
  },
  failureReason: {
    type: String
  },
  refundReason: {
    type: String
  },
  processedAt: {
    type: Date
  },
  metadata: {
    ipAddress: String,
    userAgent: String,
    channel: {
      type: String,
      enum: ['web', 'mobile', 'ussd', 'agent'],
      default: 'web'
    }
  },
  fees: {
    providerFee: {
      type: Number,
      default: 0
    },
    platformFee: {
      type: Number,
      default: 0
    },
    totalFees: {
      type: Number,
      default: 0
    }
  }
}, {
  timestamps: true
});

// Indexes for performance
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ transactionId: 1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ paymentMethod: 1 });
paymentSchema.index({ planType: 1 });

// Virtual for net amount
paymentSchema.virtual('netAmount').get(function() {
  return this.amount - (this.fees?.totalFees || 0);
});

// Static method to calculate days from plan type
paymentSchema.statics.getDaysForPlan = function(planType, customDays = null) {
  const planDays = {
    daily: 1,
    weekly: 7,
    monthly: 30
  };
  
  if (planType === 'custom' && customDays) {
    return customDays;
  }
  
  return planDays[planType] || 1;
};

// Pre-save hook to set days added based on plan type
paymentSchema.pre('save', function(next) {
  if (this.isNew && !this.daysAdded) {
    this.daysAdded = this.constructor.getDaysForPlan(this.planType);
  }
  next();
});

// Method to mark payment as completed
paymentSchema.methods.complete = async function() {
  this.status = 'completed';
  this.processedAt = new Date();
  await this.save();
  return this;
};

// Method to mark payment as failed
paymentSchema.methods.fail = async function(reason) {
  this.status = 'failed';
  this.failureReason = reason;
  this.processedAt = new Date();
  await this.save();
  return this;
};

module.exports = mongoose.model('Payment', paymentSchema);
