import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

// Device service
export const deviceService = {
  getAll: () => api.get('/devices'),
  getById: (id) => api.get(`/devices/${id}`),
  getStatus: (id) => api.get(`/devices/${id}/status`),
  lock: (id, reason) => api.post(`/devices/${id}/lock`, { reason }),
  unlock: (id, durationDays) => api.post(`/devices/${id}/unlock`, { durationDays }),
  getStats: () => api.get('/devices/stats/overview'),
};

// Payment service
export const paymentService = {
  initiate: (data) => api.post('/payments/initiate', data),
  getHistory: () => api.get('/payments/history'),
  getById: (id) => api.get(`/payments/${id}`),
};

// Yaka service
export const yakaService = {
  getAll: (params) => api.get('/yaka', { params }),
  recordPurchase: (data) => api.post('/yaka/purchase', data),
  getConsumption: (params) => api.get('/yaka/consumption', { params }),
  getProjection: (params) => api.get('/yaka/projection', { params }),
  addDailyConsumption: (data) => api.post('/yaka/consumption/daily', data),
  getRates: () => api.get('/yaka/rates'),
};

// Auth service
export const authService = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  logout: () => {
    localStorage.removeItem('token');
  },
  getCurrentUser: () => api.get('/auth/me'),
};

// MQTT status
export const mqttService = {
  getStatus: () => api.get('/mqtt/status'),
};
