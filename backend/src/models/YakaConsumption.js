const mongoose = require('mongoose');

const yakaConsumptionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  meterNumber: {
    type: String,
    required: true,
    uppercase: true,
    trim: true
  },
  tokenAmount: {
    type: Number,
    required: true,
    min: 0
  },
  currency: {
    type: String,
    default: 'UGX'
  },
  kWhReceived: {
    type: Number,
    required: true,
    min: 0
  },
  purchaseDate: {
    type: Date,
    required: true,
    default: Date.now
  },
  tokenCode: {
    type: String,
    required: true
  },
  vendorId: {
    type: String
  },
  dailyConsumption: [{
    date: {
      type: Date,
      required: true
    },
    kWhUsed: {
      type: Number,
      default: 0
    },
    costPerKWh: {
      type: Number,
      default: 0
    }
  }],
  remainingBalance: {
    type: Number,
    default: 0
  },
  projectedMonthlySpend: {
    type: Number,
    default: 0
  },
  averageDailyConsumption: {
    type: Number,
    default: 0
  },
  consumptionTrend: {
    type: String,
    enum: ['increasing', 'decreasing', 'stable'],
    default: 'stable'
  },
  alertsEnabled: {
    type: Boolean,
    default: true
  },
  lowBalanceThreshold: {
    type: Number,
    default: 1000 // UGX
  },
  lastAlertSent: {
    type: Date
  }
}, {
  timestamps: true
});

// Indexes for performance
yakaConsumptionSchema.index({ userId: 1, purchaseDate: -1 });
yakaConsumptionSchema.index({ meterNumber: 1 });
yakaConsumptionSchema.index({ 'dailyConsumption.date': -1 });

// Virtual for rate per kWh
yakaConsumptionSchema.virtual('ratePerKWh').get(function() {
  if (this.kWhReceived === 0) return 0;
  return this.tokenAmount / this.kWhReceived;
});

// Virtual for days since purchase
yakaConsumptionSchema.virtual('daysSincePurchase').get(function() {
  const now = new Date();
  const purchased = this.purchaseDate;
  return Math.floor((now - purchased) / (1000 * 60 * 60 * 24));
});

// Method to calculate daily consumption rate
yakaConsumptionSchema.methods.calculateDailyRate = function() {
  const days = this.daysSincePurchase || 1;
  const totalConsumed = this.dailyConsumption.reduce((sum, day) => sum + day.kWhUsed, 0);
  this.averageDailyConsumption = totalConsumed / days;
  return this.averageDailyConsumption;
};

// Method to project monthly spend
yakaConsumptionSchema.methods.projectMonthlySpend = function() {
  const ratePerKWh = this.ratePerKWh;
  const avgDailyConsumption = this.averageDailyConsumption || this.calculateDailyRate();
  
  // Project for 30 days
  this.projectedMonthlySpend = Math.round(avgDailyConsumption * 30 * ratePerKWh);
  
  // Determine trend
  const recentConsumption = this.dailyConsumption.slice(-7);
  const olderConsumption = this.dailyConsumption.slice(-14, -7);
  
  if (recentConsumption.length > 0 && olderConsumption.length > 0) {
    const recentAvg = recentConsumption.reduce((sum, d) => sum + d.kWhUsed, 0) / recentConsumption.length;
    const olderAvg = olderConsumption.reduce((sum, d) => sum + d.kWhUsed, 0) / olderConsumption.length;
    
    if (recentAvg > olderAvg * 1.1) {
      this.consumptionTrend = 'increasing';
    } else if (recentAvg < olderAvg * 0.9) {
      this.consumptionTrend = 'decreasing';
    } else {
      this.consumptionTrend = 'stable';
    }
  }
  
  return this.projectedMonthlySpend;
};

// Method to add daily consumption
yakaConsumptionSchema.methods.addDailyConsumption = function(date, kwhUsed) {
  const existingEntry = this.dailyConsumption.find(
    entry => entry.date.toDateString() === new Date(date).toDateString()
  );
  
  if (existingEntry) {
    existingEntry.kWhUsed += kwhUsed;
  } else {
    this.dailyConsumption.push({
      date: new Date(date),
      kWhUsed: kwhUsed,
      costPerKWh: this.ratePerKWh
    });
  }
  
  // Keep only last 90 days of data
  if (this.dailyConsumption.length > 90) {
    this.dailyConsumption = this.dailyConsumption.slice(-90);
  }
  
  this.calculateDailyRate();
  this.projectMonthlySpend();
  
  return this;
};

// Static method to get current Yaka rates in Uganda
yakaConsumptionSchema.statics.getCurrentRates = function() {
  // These are approximate rates as of 2024 (UGX per kWh)
  return {
    domestic: 520, // Standard domestic rate
    lifeline: 420, // For low consumption (<50kWh/month)
    commercial: 680,
    industrial: 590,
    streetLighting: 450
  };
};

// Static method to estimate kWh from amount
yakaConsumptionSchema.statics.estimateKWhFromAmount = function(amountUgx) {
  const rates = this.getCurrentRates();
  // Using average domestic rate
  const avgRate = (rates.domestic + rates.lifeline) / 2;
  return Math.round(amountUgx / avgRate * 100) / 100;
};

module.exports = mongoose.model('YakaConsumption', yakaConsumptionSchema);
