const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const SibApiV3Sdk = require('sib-api-v3-sdk');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Initialize Firebase Admin
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '{}');

if (Object.keys(serviceAccount).length > 0) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

// Initialize Brevo
const defaultClient = SibApiV3Sdk.ApiClient.instance;
const apiKey = defaultClient.authentications['api-key'];
apiKey.apiKey = process.env.BREVO_API_KEY;

// Routes
app.post('/api/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Create user in Firebase Auth
    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: name
    });
    
    // Save additional user data to Firestore
    await admin.firestore().collection('users').doc(userRecord.uid).set({
      name,
      email,
      createdAt: new Date(),
      loginCount: 0
    });
    
    // Send welcome email
    await sendWelcomeEmail(name, email);
    
    res.status(201).json({
      success: true,
      message: 'User created successfully',
      user: {
        uid: userRecord.uid,
        email: userRecord.email,
        name: userRecord.displayName
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // In a real implementation, you would verify the password
    // For Firebase, you might use the Firebase Auth REST API
    
    // For demo purposes, we'll just get the user data
    const user = await admin.auth().getUserByEmail(email);
    
    // Update login count in Firestore
    await admin.firestore().collection('users').doc(user.uid).update({
      lastLogin: new Date(),
      loginCount: admin.firestore.FieldValue.increment(1)
    });
    
    res.status(200).json({
      success: true,
      message: 'Login successful',
      user: {
        uid: user.uid,
        email: user.email,
        name: user.displayName
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

app.post('/api/google-auth', async (req, res) => {
  try {
    const { credential } = req.body;
    
    // Verify Google ID token
    const decodedToken = await admin.auth().verifyIdToken(credential);
    const { uid, email, name, picture } = decodedToken;
    
    // Save/update user data in Firestore
    await admin.firestore().collection('users').doc(uid).set({
      name,
      email,
      picture,
      lastLogin: new Date(),
      loginCount: admin.firestore.FieldValue.increment(1)
    }, { merge: true });
    
    // Send welcome email
    await sendWelcomeEmail(name, email);
    
    res.status(200).json({
      success: true,
      message: 'Google authentication successful',
      user: {
        uid,
        email,
        name,
        picture
      }
    });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

async function sendWelcomeEmail(name, email) {
  try {
    const apiInstance = new SibApiV3Sdk.TransactionalEmailsApi();
    const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
    
    sendSmtpEmail.subject = "Welcome to Our App!";
    sendSmtpEmail.htmlContent = `
      <html>
        <body>
          <h1>Welcome, ${name}!</h1>
          <p>Thank you for signing up for our service.</p>
          <p>We're excited to have you on board.</p>
        </body>
      </html>
    `;
    sendSmtpEmail.sender = { 
      name: "Your App Name", 
      email: process.env.FROM_EMAIL || "noreply@yourapp.com" 
    };
    sendSmtpEmail.to = [{ email, name }];
    
    await apiInstance.sendTransacEmail(sendSmtpEmail);
    console.log('Welcome email sent to:', email);
  } catch (error) {
    console.error('Error sending welcome email:', error);
    // Don't throw error as email failure shouldn't break the auth flow
  }
}

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'OK', message: 'Server is running' });
});

// Export the Express API
module.exports = app;
