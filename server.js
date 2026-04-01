require('dotenv').config();
const app = require('./app');
const mongoose = require('mongoose');
const { loadConfig } = require('./utils/configLoader');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/workflow_platform';

async function start() {
  try {
    // Load workflow config first
    loadConfig();

    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    logger.info('MongoDB connected', { uri: MONGODB_URI });

    // Start HTTP server
    app.listen(PORT, () => {
      logger.info(`Workflow Decision Platform running on port ${PORT}`, {
        env: process.env.NODE_ENV || 'development',
        port: PORT
      });
    });
  } catch (err) {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received — shutting down gracefully');
  await mongoose.disconnect();
  process.exit(0);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: String(reason) });
});

start();
