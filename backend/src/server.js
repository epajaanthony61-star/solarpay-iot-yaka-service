const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const connectDB = require('./config/database');
const mqttBroker = require('./services/mqttBroker');
const paymentWebhooksRouter = require('./routes/paymentWebhooks');
const devicesRouter = require('./routes/devices');
const yakaRouter = require('./routes/yaka');

const app = express();

// Connect to database
connectDB();

// Middleware
app.use(helmet()); // Security headers
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3001',
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined')); // Logging

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { error: 'Too many requests, please try again later' }
});

app.use('/api/', limiter);

// Webhook routes (no rate limiting for webhooks)
app.use('/api/webhooks/payments', paymentWebhooksRouter);

// API Routes
// Note: In a real application, you would add authentication middleware here
app.use('/api/devices', devicesRouter);
app.use('/api/yaka', yakaRouter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// MQTT Broker status
app.get('/api/mqtt/status', (req, res) => {
  const clients = mqttBroker.getConnectedClients();
  res.json({
    success: true,
    data: {
      brokerRunning: !!mqttBroker.server,
      connectedClients: clients.filter(c => c.connected).length,
      totalClients: clients.length,
      clients
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Validation Error',
      details: err.message
    });
  }

  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired token'
    });
  }

  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.path}`
  });
});

// Start server and MQTT broker
const PORT = process.env.PORT || 3000;
const MQTT_PORT = parseInt(process.env.MQTT_PORT) || 1883;

async function startServer() {
  try {
    // Start MQTT broker
    await mqttBroker.start(MQTT_PORT);
    console.log(`MQTT Broker started on port ${MQTT_PORT}`);

    // Start Express server
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`API Base URL: http://localhost:${PORT}/api`);
    });

  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  await mqttBroker.stop();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received. Shutting down gracefully...');
  await mqttBroker.stop();
  process.exit(0);
});

startServer();

module.exports = app;
