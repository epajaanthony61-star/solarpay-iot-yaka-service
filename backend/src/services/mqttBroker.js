const aedes = require('aedes')();
const net = require('net');
const { v4: uuidv4 } = require('uuid');

class MQTTBrokerService {
  constructor() {
    this.server = null;
    this.clients = new Map();
    this.deviceTopics = new Map();
  }

  start(port = 1883) {
    return new Promise((resolve, reject) => {
      try {
        this.server = net.createServer(aedes.handle);
        
        this.server.listen(port, () => {
          console.log(`MQTT Broker running on port ${port}`);
          resolve(this.server);
        });

        // Handle client connections
        aedes.on('client', (client) => {
          console.log(`Client connected: ${client.id}`);
          this.clients.set(client.id, {
            connected: true,
            subscribedTopics: [],
            lastSeen: new Date()
          });
        });

        // Handle client disconnections
        aedes.on('clientDisconnect', (client) => {
          console.log(`Client disconnected: ${client.id}`);
          const clientData = this.clients.get(client.id);
          if (clientData) {
            clientData.connected = false;
            clientData.disconnectedAt = new Date();
          }
        });

        // Handle subscriptions
        aedes.on('subscribe', (subscriptions, client) => {
          console.log(`Client ${client.id} subscribed to: ${subscriptions.map(s => s.topic).join(', ')}`);
          const clientData = this.clients.get(client.id);
          if (clientData) {
            subscriptions.forEach(sub => {
              if (!clientData.subscribedTopics.includes(sub.topic)) {
                clientData.subscribedTopics.push(sub.topic);
              }
            });
          }
        });

        // Handle unsubscriptions
        aedes.on('unsubscribe', (topics, client) => {
          console.log(`Client ${client.id} unsubscribed from: ${topics.join(', ')}`);
          const clientData = this.clients.get(client.id);
          if (clientData) {
            clientData.subscribedTopics = clientData.subscribedTopics.filter(
              topic => !topics.includes(topic)
            );
          }
        });

        // Handle published messages
        aedes.on('publish', async (packet, client) => {
          if (packet && packet.topic) {
            console.log(`Message published to ${packet.topic}`);
            
            // Log telemetry data
            if (packet.topic.includes('/telemetry')) {
              await this.handleTelemetryData(packet.topic, packet.payload);
            }

            // Log status updates
            if (packet.topic.includes('/status')) {
              await this.handleStatusUpdate(packet.topic, packet.payload);
            }
          }
        });

        // Handle errors
        aedes.on('clientError', (client, error) => {
          console.error(`Client error for ${client ? client.id : 'unknown'}: ${error.message}`);
        });

        aedes.on('connectionError', (client, error) => {
          console.error(`Connection error: ${error.message}`);
        });

        this.server.on('error', (err) => {
          console.error(`MQTT Server error: ${err.message}`);
          reject(err);
        });

      } catch (error) {
        reject(error);
      }
    });
  }

  async handleTelemetryData(topic, payload) {
    try {
      const data = JSON.parse(payload.toString());
      console.log(`Telemetry received: ${topic}`, data);
      // Here you would save to database or process further
    } catch (error) {
      console.error('Error parsing telemetry data:', error);
    }
  }

  async handleStatusUpdate(topic, payload) {
    try {
      const data = JSON.parse(payload.toString());
      console.log(`Status update received: ${topic}`, data);
      // Update device status in database
    } catch (error) {
      console.error('Error parsing status update:', error);
    }
  }

  async sendCommand(deviceId, command, payload = {}) {
    const topic = `solar/payg/${deviceId}/command`;
    const message = {
      command,
      ...payload,
      timestamp: new Date().toISOString(),
      messageId: uuidv4()
    };

    return new Promise((resolve, reject) => {
      aedes.publish({
        topic,
        payload: Buffer.from(JSON.stringify(message)),
        qos: 1,
        retain: false
      }, (err) => {
        if (err) {
          console.error('Error sending MQTT command:', err);
          reject(err);
        } else {
          console.log(`Command sent to ${topic}:`, message);
          resolve({ success: true, topic, message });
        }
      });
    });
  }

  async unlockDevice(deviceId, activationCode, durationDays) {
    return this.sendCommand(deviceId, 'unlock', {
      activationCode,
      duration: durationDays,
      expiresAt: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
    });
  }

  async lockDevice(deviceId, reason = 'payment_overdue') {
    return this.sendCommand(deviceId, 'lock', {
      reason,
      timestamp: new Date().toISOString()
    });
  }

  async getStatus(deviceId) {
    const topic = `solar/payg/${deviceId}/status`;
    return new Promise((resolve, reject) => {
      aedes.publish({
        topic,
        payload: Buffer.from(JSON.stringify({ command: 'get_status' })),
        qos: 1
      }, (err) => {
        if (err) reject(err);
        else resolve({ success: true, message: 'Status request sent' });
      });
    });
  }

  getConnectedClients() {
    return Array.from(this.clients.entries()).map(([id, data]) => ({
      clientId: id,
      connected: data.connected,
      subscribedTopics: data.subscribedTopics,
      lastSeen: data.lastSeen
    }));
  }

  stop() {
    return new Promise((resolve, reject) => {
      if (this.server) {
        this.server.close(() => {
          aedes.close(() => {
            console.log('MQTT Broker stopped');
            resolve();
          });
        });
      } else {
        resolve();
      }
    });
  }
}

module.exports = new MQTTBrokerService();
