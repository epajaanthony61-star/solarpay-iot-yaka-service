# PAYG Solar & Utility Management Dashboard - Specification

## 1. Executive Summary

This application enables rural households to access solar equipment through daily/weekly micro-installments via USSD or Mobile Money payments. Upon payment confirmation, the system automatically sends activation codes or MQTT commands to unlock hardware units. An urban module tracks Yaka electricity token consumption rates and projects monthly spending in UGX (Ugandan Shillings).

## 2. System Architecture

### 2.1 Components
- **Backend API** (Node.js/Express): RESTful API for payment processing, user management, and device control
- **MQTT Broker** (Mosca/Aedes): Real-time communication with IoT devices
- **Payment Gateway Integration**: Mobile Money (MTN, Airtel) and USSD callbacks
- **Frontend Dashboard** (React): Admin and user interfaces
- **Database** (MongoDB): User data, payment history, device status, consumption tracking

### 2.2 Technology Stack
- Backend: Node.js, Express.js
- MQTT Broker: Aedes (lightweight MQTT broker for Node.js)
- Database: MongoDB with Mongoose ODM
- Frontend: React, TailwindCSS, Chart.js
- Authentication: JWT tokens
- Payment Webhooks: MTN MoMo, Airtel Money APIs

## 3. Core Features

### 3.1 Rural PAYG Solar Module
- **User Registration**: Phone number, location, device type
- **Payment Plans**: Daily (UGX 1,000), Weekly (UGX 6,000), Monthly (UGX 20,000)
- **Payment Methods**: 
  - Mobile Money (MTN, Airtel)
  - USSD code integration
- **Device Activation**: 
  - Automatic MQTT command on payment success
  - SMS activation code fallback
- **Device Monitoring**: Real-time status, battery level, consumption
- **Payment History**: Transaction logs, outstanding balances

### 3.2 Urban Yaka Token Module
- **Token Purchase Tracking**: Record Yaka token purchases
- **Consumption Rate Calculation**: Daily kWh usage patterns
- **Monthly Projection**: AI-based spending forecasts
- **Alerts**: Low balance warnings, unusual consumption spikes
- **Analytics**: Charts showing consumption trends

### 3.3 Admin Dashboard
- User management
- Device monitoring
- Payment reconciliation
- Revenue analytics
- System health monitoring

## 4. Data Models

### 4.1 User Schema
```javascript
{
  _id: ObjectId,
  phoneNumber: String (unique),
  name: String,
  location: {
    type: String (rural/urban),
    district: String,
    coordinates: [Number]
  },
  accountType: String (solar/yaka/both),
  createdAt: Date,
  status: String (active/suspended/inactive)
}
```

### 4.2 Device Schema
```javascript
{
  _id: ObjectId,
  userId: ObjectId (ref: User),
  deviceId: String (unique),
  deviceType: String (solar_inverter/solar_home_system),
  status: String (locked/unlocked/maintenance),
  mqttTopic: String,
  lastSeen: Date,
  batteryLevel: Number,
  powerOutput: Number,
  installationDate: Date
}
```

### 4.3 Payment Schema
```javascript
{
  _id: ObjectId,
  userId: ObjectId (ref: User),
  amount: Number,
  currency: String (default: UGX),
  paymentMethod: String (mtn_momo/airtel_money/ussd),
  transactionId: String (unique),
  status: String (pending/completed/failed/refunded),
  planType: String (daily/weekly/monthly),
  daysAdded: Number,
  webhookPayload: Object,
  createdAt: Date,
  processedAt: Date
}
```

### 4.4 Yaka Consumption Schema
```javascript
{
  _id: ObjectId,
  userId: ObjectId (ref: User),
  meterNumber: String,
  tokenAmount: Number,
  kWhReceived: Number,
  purchaseDate: Date,
  dailyConsumption: [{
    date: Date,
    kWhUsed: Number
  }],
  projectedMonthlySpend: Number
}
```

### 4.5 Activation Log Schema
```javascript
{
  _id: ObjectId,
  deviceId: ObjectId (ref: Device),
  paymentId: ObjectId (ref: Payment),
  activationCode: String,
  mqttMessage: Object,
  status: String (sent/delivered/failed),
  sentAt: Date,
  deliveredAt: Date
}
```

## 5. API Endpoints

### 5.1 Authentication
- POST `/api/auth/register` - Register new user
- POST `/api/auth/login` - User login
- POST `/api/auth/refresh` - Refresh JWT token

### 5.2 Payments
- POST `/api/payments/initiate` - Initiate payment
- POST `/api/payments/webhook/mtn` - MTN MoMo webhook
- POST `/api/payments/webhook/airtel` - Airtel Money webhook
- GET `/api/payments/history` - User payment history
- GET `/api/payments/:id` - Get payment details

### 5.3 Devices
- GET `/api/devices` - List user devices
- GET `/api/devices/:id` - Get device details
- POST `/api/devices/:id/lock` - Lock device (admin)
- POST `/api/devices/:id/unlock` - Unlock device (admin)
- GET `/api/devices/:id/status` - Real-time device status

### 5.4 Yaka Tokens
- POST `/api/yaka/purchase` - Record token purchase
- GET `/api/yaka/consumption` - Get consumption history
- GET `/api/yaka/projection` - Get monthly projection
- PUT `/api/yaka/meter` - Update meter information

### 5.5 Admin
- GET `/api/admin/users` - List all users
- GET `/api/admin/revenue` - Revenue analytics
- GET `/api/admin/devices/status` - Device health overview
- POST `/api/admin/broadcast` - Send broadcast message

## 6. MQTT Topics Structure

```
solar/payg/{deviceId}/command     - Send commands to device
solar/payg/{deviceId}/status      - Device status updates
solar/payg/{deviceId}/telemetry   - Sensor data (voltage, current, etc.)
yaka/urban/{meterId}/consumption  - Consumption data
```

### 6.1 Command Payload Example
```json
{
  "command": "unlock",
  "activationCode": "ABC123XYZ",
  "duration": 7,
  "timestamp": "2024-01-15T10:30:00Z"
}
```

## 7. Payment Flow

1. User initiates payment via USSD or Mobile Money
2. Payment gateway processes transaction
3. Webhook notifies our backend
4. Backend validates payment signature
5. Payment record created in database
6. MQTT command sent to device
7. Activation code generated and sent via SMS
8. Device unlocks and confirms via MQTT
9. User receives confirmation SMS

## 8. Security Considerations

- JWT authentication for API endpoints
- Webhook signature verification
- MQTT over TLS/SSL
- Encrypted sensitive data at rest
- Rate limiting on API endpoints
- Input validation and sanitization
- CORS configuration
- Environment variable management

## 9. Scalability & Performance

- Horizontal scaling with load balancers
- Redis caching for frequently accessed data
- Message queue for webhook processing
- Database indexing on critical fields
- CDN for static assets
- MQTT broker clustering

## 10. Monitoring & Alerts

- Application performance monitoring (APM)
- MQTT connection monitoring
- Payment failure alerts
- Device offline notifications
- Database health checks
- Error logging and tracking

## 11. Deployment Architecture

- Docker containers for microservices
- Kubernetes orchestration
- CI/CD pipeline
- Staging and production environments
- Automated backups
- Disaster recovery plan

## 12. Future Enhancements

- Machine learning for consumption prediction
- Integration with more payment providers
- Mobile app (iOS/Android)
- Offline payment reconciliation
- Multi-language support
- Carbon credit tracking
- Peer-to-peer energy trading
