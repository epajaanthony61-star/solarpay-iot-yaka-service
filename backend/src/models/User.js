const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  phoneNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    match: [/^\+?[\d\s-]{10,}$/, 'Please enter a valid phone number']
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
    match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email']
  },
  password: {
    type: String,
    required: function() {
      return this.role === 'admin';
    },
    minlength: 6
  },
  location: {
    type: {
      type: {
        type: String,
        enum: ['rural', 'urban'],
        required: true
      },
      district: String,
      subCounty: String,
      village: String,
      coordinates: {
        type: [Number], // [longitude, latitude]
        default: [0, 0]
      }
    },
    required: true
  },
  accountType: {
    type: String,
    enum: ['solar', 'yaka', 'both'],
    default: 'solar'
  },
  role: {
    type: String,
    enum: ['user', 'admin', 'agent'],
    default: 'user'
  },
  status: {
    type: String,
    enum: ['active', 'suspended', 'inactive'],
    default: 'active'
  },
  kycVerified: {
    type: Boolean,
    default: false
  },
  creditScore: {
    type: Number,
    default: 0
  },
  totalPayments: {
    type: Number,
    default: 0
  },
  outstandingBalance: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Index for faster queries
userSchema.index({ phoneNumber: 1 });
userSchema.index({ 'location.type': 1 });
userSchema.index({ status: 1 });

// Virtual for full location
userSchema.virtual('location.fullAddress').get(function() {
  const loc = this.location;
  return `${loc.village || ''}, ${loc.subCounty || ''}, ${loc.district || ''}`.replace(/^,\s*/, '');
});

module.exports = mongoose.model('User', userSchema);
