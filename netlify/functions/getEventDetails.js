// netlify/functions/getEventDetails.js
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
  console.log("📋 getEventDetails function called");
  
  try {
    const eventId = event.queryStringParameters?.eventId;
    
    if (!eventId) {
      return { 
        statusCode: 400, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Missing eventId" }) 
      };
    }

    console.log("📋 Getting event:", eventId);
    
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
    
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        id: eventDoc.id,
        name: eventData.name,
        duration: eventData.duration || 30, // Default to 30 minutes
        maxParticipants: eventData.maxParticipants,
        isActive: eventData.isActive,
        instructions: eventData.instructions || ""
      })
    };

  } catch (err) {
    console.error("❌ getEventDetails error:", err);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        error: "Failed to load event details",
        details: err.message 
      })
    };
  }
};