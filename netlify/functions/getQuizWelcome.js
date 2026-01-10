// netlify/functions/getQuizWelcome.js
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });
}

const db = admin.firestore();

exports.handler = async (event) => {
  console.log("🎯 getQuizWelcome function called");
  
  try {
    const token = event.queryStringParameters?.token;
    
    if (!token) {
      return { 
        statusCode: 400, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Missing token" }) 
      };
    }

    // Find participant
    const participantSnap = await db
      .collection("participants")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (participantSnap.empty) {
      return { 
        statusCode: 403, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Invalid token" }) 
      };
    }

    const participant = participantSnap.docs[0].data();
    const eventId = participant.eventId;

    // Get event details
    const eventDoc = await db.collection("events").doc(eventId).get();
    
    if (!eventDoc.exists) {
      return { 
        statusCode: 404, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Event not found" }) 
      };
    }

    const eventData = eventDoc.data();
    
    // Count questions
    const questionsSnap = await db
      .collection("questions")
      .where("eventId", "==", eventId)
      .get();

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        eventName: eventData.name || "Quiz",
        duration: eventData.duration || 30,
        questionCount: questionsSnap.size,
        welcomeImage: eventData.welcomeImage || "",
        welcomeMessage: eventData.welcomeMessage || "",
        instructions: eventData.instructions || ""
      })
    };

  } catch (err) {
    console.error("❌ getQuizWelcome error:", err);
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