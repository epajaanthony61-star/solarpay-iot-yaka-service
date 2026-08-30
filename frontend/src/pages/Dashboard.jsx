import React, { useState, useEffect } from 'react';
import { deviceService, yakaService } from '../services/api';

const Dashboard = () => {
  const [deviceStats, setDeviceStats] = useState(null);
  const [yakaProjection, setYakaProjection] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [deviceRes, yakaRes] = await Promise.all([
        deviceService.getStats(),
        yakaService.getProjection()
      ]);

      setDeviceStats(deviceRes.data.data);
      setYakaProjection(yakaRes.data.data);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-gray-900">
            PAYG Solar Dashboard
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Manage your solar payments and track electricity consumption
          </p>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4 mb-8">
          {/* Total Devices */}
          <div className="stat-card">
            <dt className="text-sm font-medium text-gray-500 truncate">
              Total Devices
            </dt>
            <dd className="mt-1 text-3xl font-semibold text-gray-900">
              {deviceStats?.totalDevices || 0}
            </dd>
          </div>

          {/* Online Devices */}
          <div className="stat-card" style={{ borderLeftColor: '#22c55e' }}>
            <dt className="text-sm font-medium text-gray-500 truncate">
              Online Devices
            </dt>
            <dd className="mt-1 text-3xl font-semibold text-gray-900">
              {deviceStats?.onlineDevices || 0}
            </dd>
          </div>

          {/* Projected Monthly Spend */}
          <div className="stat-card" style={{ borderLeftColor: '#FDB813' }}>
            <dt className="text-sm font-medium text-gray-500 truncate">
              Projected Monthly Spend (UGX)
            </dt>
            <dd className="mt-1 text-3xl font-semibold text-gray-900">
              {yakaProjection?.projectedMonthlySpend?.toLocaleString() || '0'}
            </dd>
          </div>

          {/* Consumption Trend */}
          <div className="stat-card" style={{ borderLeftColor: '#FF6B35' }}>
            <dt className="text-sm font-medium text-gray-500 truncate">
              Consumption Trend
            </dt>
            <dd className="mt-1 text-3xl font-semibold text-gray-900 capitalize">
              {yakaProjection?.dominantTrend || 'N/A'}
            </dd>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Solar Devices Section */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Solar Device Status
            </h2>
            {deviceStats?.byStatus && (
              <div className="space-y-3">
                {Object.entries(deviceStats.byStatus).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between">
                    <span className="text-sm text-gray-600 capitalize">{status}</span>
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-primary-100 text-primary-800">
                      {count} devices
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-6">
              <button className="btn-primary w-full">
                View All Devices
              </button>
            </div>
          </div>

          {/* Yaka Recommendations */}
          <div className="card">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Energy Recommendations
            </h2>
            {yakaProjection?.recommendations && yakaProjection.recommendations.length > 0 ? (
              <div className="space-y-3">
                {yakaProjection.recommendations.map((rec, index) => (
                  <div
                    key={index}
                    className={`p-4 rounded-lg ${
                      rec.type === 'warning'
                        ? 'bg-red-50 border border-red-200'
                        : rec.type === 'info'
                        ? 'bg-blue-50 border border-blue-200'
                        : 'bg-green-50 border border-green-200'
                    }`}
                  >
                    <p className={`text-sm ${
                      rec.type === 'warning'
                        ? 'text-red-800'
                        : rec.type === 'info'
                        ? 'text-blue-800'
                        : 'text-green-800'
                    }`}>
                      {rec.message}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">
                No recommendations at this time. Your energy usage looks good!
              </p>
            )}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="mt-8 card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Quick Actions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button className="btn-primary flex items-center justify-center space-x-2">
              <span>Make Payment</span>
            </button>
            <button className="btn-secondary flex items-center justify-center space-x-2">
              <span>Record Yaka Token</span>
            </button>
            <button className="btn-secondary flex items-center justify-center space-x-2">
              <span>View History</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Dashboard;
