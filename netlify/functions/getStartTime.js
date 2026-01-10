// netlify/functions/getStartTime.js
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    })
  });
}

const db = admin.firestore();

exports.handler = async (event) => {
  console.log("⏰ getStartTime function called");
  
  // Accept both email and token
  const email = event.queryStringParameters?.email;
  const token = event.queryStringParameters?.token;
  
  if (!email && !token) {
    return { 
      statusCode: 400, 
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ error: "Missing email or token" })
    };
  }

  try {
    let snapshot;
    
    if (token) {
      console.log("🔍 Looking for participant by token:", token);
      snapshot = await db
        .collection("participants")
        .where("token", "==", token)
        .limit(1)
        .get();
    } else {
      console.log("🔍 Looking for participant by email:", email);
      snapshot = await db
        .collection("participants")
        .where("email", "==", email)
        .limit(1)
        .get();
    }

    if (snapshot.empty) {
      console.log("❌ Participant not found");
      return { 
        statusCode: 404, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Participant not found" })
      };
    }

    const data = snapshot.docs[0].data();
    
    // If participant hasn't started yet, mark as started now
    if (!data.startedAt) {
      console.log("⚡ Participant hasn't started yet, marking as started");
      const participantRef = snapshot.docs[0].ref;
      await participantRef.update({
        startedAt: admin.firestore.FieldValue.serverTimestamp(),
        used: true
      });
      
      // Return current time
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ startedAt: Date.now() })
      };
    }
    
    const startedAt = data.startedAt.toMillis();
    console.log("✅ Start time found:", new Date(startedAt).toLocaleString());

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ startedAt })
    };
    
  } catch (err) {
    console.error("❌ getStartTime error:", err);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      })
    };
  }
};
