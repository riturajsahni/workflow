const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { loadConfig } = require('../utils/configLoader');

let mongod;

/**
 * Start in-memory MongoDB before all tests.
 */
async function connect() {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  loadConfig(); // ensure config is loaded
}

/**
 * Clear all collections between tests.
 */
async function clearDatabase() {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
}

/**
 * Disconnect and stop mongod after all tests.
 */
async function disconnect() {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongod.stop();
}

module.exports = { connect, clearDatabase, disconnect };
