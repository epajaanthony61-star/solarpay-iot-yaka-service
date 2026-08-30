const express = require('express');
const { body, query } = require('express-validator');
const YakaConsumption = require('../models/YakaConsumption');
const User = require('../models/User');

const router = express.Router();

// GET /api/yaka - Get all Yaka consumption records for user
router.get('/', async (req, res) => {
  try {
    const { limit = 10, page = 1 } = req.query;
    
    const records = await YakaConsumption.find({ userId: req.user._id })
      .sort('-purchaseDate')
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await YakaConsumption.countDocuments({ userId: req.user._id });

    res.json({
      success: true,
      count: records.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      data: records
    });

  } catch (error) {
    console.error('Error fetching Yaka records:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/yaka/purchase - Record a new Yaka token purchase
router.post('/purchase', [
  body('meterNumber').notEmpty().withMessage('Meter number is required'),
  body('tokenAmount').isNumeric().withMessage('Token amount must be a number'),
  body('kWhReceived').isNumeric().withMessage('kWh received must be a number'),
  body('tokenCode').notEmpty().withMessage('Token code is required')
], async (req, res) => {
  try {
    const { meterNumber, tokenAmount, kWhReceived, tokenCode, vendorId } = req.body;

    // Create new Yaka consumption record
    const yakaRecord = new YakaConsumption({
      userId: req.user._id,
      meterNumber,
      tokenAmount,
      currency: 'UGX',
      kWhReceived,
      tokenCode,
      vendorId,
      purchaseDate: new Date(),
      remainingBalance: kWhReceived,
      alertsEnabled: true
    });

    // Calculate initial projections
    yakaRecord.projectMonthlySpend();

    await yakaRecord.save();

    res.status(201).json({
      success: true,
      message: 'Yaka token purchase recorded successfully',
      data: yakaRecord
    });

  } catch (error) {
    console.error('Error recording Yaka purchase:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/yaka/consumption - Get consumption history and analytics
router.get('/consumption', [
  query('meterNumber').optional(),
  query('days').isNumeric().withMessage('Days must be a number').optional()
], async (req, res) => {
  try {
    const { meterNumber, days = 30 } = req.query;
    
    const filter = { userId: req.user._id };
    if (meterNumber) {
      filter.meterNumber = meterNumber;
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(days));

    // Get the most recent record for each meter
    const latestRecords = await YakaConsumption.aggregate([
      { $match: filter },
      { $sort: { purchaseDate: -1 } },
      {
        $group: {
          _id: '$meterNumber',
          latestRecord: { $first: '$$ROOT' }
        }
      }
    ]);

    // Process consumption data
    const consumptionData = latestRecords.map(record => {
      const latest = record.latestRecord;
      
      // Filter daily consumption within the date range
      const filteredDaily = latest.dailyConsumption.filter(
        day => new Date(day.date) >= cutoffDate
      );

      return {
        meterNumber: latest.meterNumber,
        tokenAmount: latest.tokenAmount,
        kWhReceived: latest.kWhReceived,
        ratePerKWh: latest.ratePerKWh,
        averageDailyConsumption: latest.averageDailyConsumption,
        projectedMonthlySpend: latest.projectedMonthlySpend,
        consumptionTrend: latest.consumptionTrend,
        dailyConsumption: filteredDaily,
        purchaseDate: latest.purchaseDate
      };
    });

    res.json({
      success: true,
      count: consumptionData.length,
      data: consumptionData
    });

  } catch (error) {
    console.error('Error fetching consumption data:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/yaka/projection - Get monthly spending projection
router.get('/projection', async (req, res) => {
  try {
    const { meterNumber } = req.query;
    
    const filter = { userId: req.user._id };
    if (meterNumber) {
      filter.meterNumber = meterNumber;
    }

    // Get latest records
    const records = await YakaConsumption.find(filter)
      .sort('-purchaseDate')
      .limit(5);

    if (records.length === 0) {
      return res.json({
        success: true,
        message: 'No consumption data available for projection',
        data: null
      });
    }

    // Calculate aggregate projections
    const totalProjectedSpend = records.reduce((sum, r) => sum + (r.projectedMonthlySpend || 0), 0);
    const avgProjectedSpend = totalProjectedSpend / records.length;

    // Get current rates
    const currentRates = YakaConsumption.getCurrentRates();

    // Analyze trends
    const trends = {
      increasing: records.filter(r => r.consumptionTrend === 'increasing').length,
      decreasing: records.filter(r => r.consumptionTrend === 'decreasing').length,
      stable: records.filter(r => r.consumptionTrend === 'stable').length
    };

    const dominantTrend = Object.keys(trends).reduce((a, b) => 
      trends[a] > trends[b] ? a : b
    );

    res.json({
      success: true,
      data: {
        projectedMonthlySpend: Math.round(avgProjectedSpend),
        currency: 'UGX',
        dominantTrend,
        trends,
        metersAnalyzed: records.length,
        currentRates,
        recommendations: generateRecommendations(avgProjectedSpend, dominantTrend, currentRates)
      }
    });

  } catch (error) {
    console.error('Error fetching projection data:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/yaka/meter - Update meter information
router.put('/meter', [
  body('oldMeterNumber').notEmpty().withMessage('Old meter number is required'),
  body('newMeterNumber').notEmpty().withMessage('New meter number is required')
], async (req, res) => {
  try {
    const { oldMeterNumber, newMeterNumber } = req.body;

    const result = await YakaConsumption.updateMany(
      {
        userId: req.user._id,
        meterNumber: oldMeterNumber
      },
      {
        $set: { meterNumber: newMeterNumber }
      }
    );

    res.json({
      success: true,
      message: `Updated ${result.modifiedCount} records`,
      data: { modifiedCount: result.modifiedCount }
    });

  } catch (error) {
    console.error('Error updating meter information:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/yaka/consumption/daily - Add daily consumption reading
router.post('/consumption/daily', [
  body('meterNumber').notEmpty().withMessage('Meter number is required'),
  body('kWhUsed').isNumeric().withMessage('kWh used must be a number'),
  body('date').isISO8601().withMessage('Valid date is required').optional()
], async (req, res) => {
  try {
    const { meterNumber, kWhUsed, date = new Date().toISOString() } = req.body;

    // Find the latest record for this meter
    const yakaRecord = await YakaConsumption.findOne({
      userId: req.user._id,
      meterNumber
    }).sort('-purchaseDate');

    if (!yakaRecord) {
      return res.status(404).json({ error: 'No Yaka record found for this meter' });
    }

    // Add daily consumption
    yakaRecord.addDailyConsumption(date, kWhUsed);
    await yakaRecord.save();

    res.json({
      success: true,
      message: 'Daily consumption recorded successfully',
      data: {
        meterNumber,
        date,
        kWhUsed,
        averageDailyConsumption: yakaRecord.averageDailyConsumption,
        projectedMonthlySpend: yakaRecord.projectedMonthlySpend
      }
    });

  } catch (error) {
    console.error('Error recording daily consumption:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/yaka/rates - Get current Yaka electricity rates
router.get('/rates', async (req, res) => {
  try {
    const rates = YakaConsumption.getCurrentRates();
    
    res.json({
      success: true,
      data: {
        rates,
        lastUpdated: new Date(),
        source: 'Uganda Electricity Distribution Company Limited (UEDCL)'
      }
    });

  } catch (error) {
    console.error('Error fetching rates:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Helper function to generate recommendations
function generateRecommendations(projectedSpend, trend, rates) {
  const recommendations = [];

  if (trend === 'increasing') {
    recommendations.push({
      type: 'warning',
      message: 'Your consumption is increasing. Consider energy-efficient appliances.',
      action: 'review_consumption'
    });
  }

  if (projectedSpend > 100000) {
    recommendations.push({
      type: 'info',
      message: 'Your projected monthly spend is high. Consider solar alternatives.',
      action: 'explore_solar'
    });
  }

  if (rates.domestic > 500) {
    recommendations.push({
      type: 'tip',
      message: 'Current electricity rates are high. Off-peak usage can reduce costs.',
      action: 'optimize_usage'
    });
  }

  return recommendations;
}

module.exports = router;
