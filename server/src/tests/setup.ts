process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/chmsu_test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.EMAIL_PROVIDER = 'console';
process.env.EMAIL_RATE_PER_SECOND = '1000';
process.env.NOTIFICATION_MAX_ATTEMPTS = '3';
