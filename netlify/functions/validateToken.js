// netlify/functions/validateToken.js
const admin = require("firebase-admin");

try {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
  }
} catch (err) {
  console.error("Firebase init error:", err);
}

const db = admin.firestore();

exports.handler = async (event) => {
  console.log("Function invoked");

  try {
    const token = event.queryStringParameters?.token;
    console.log("Token received:", token);

    if (!token) {
      return { statusCode: 400, body: "Missing token" };
    }

    const snapshot = await db
      .collection("participants")
      .where("token", "==", token)
      .limit(1)
      .get();

    console.log("Docs found:", snapshot.size);

    if (snapshot.empty) {
      return { statusCode: 403, body: "Invalid token" };
    }

    const doc = snapshot.docs[0];
    const data = doc.data();

    if (data.used) {
      return { statusCode: 403, body: "Token already used" };
    }

    // Check if event is active
    const eventDoc = await db.collection("events").doc(data.eventId).get();
    if (!eventDoc.exists) {
      return { statusCode: 404, body: "Event not found" };
    }

    const eventData = eventDoc.data();
    if (!eventData.isActive) {
      return { statusCode: 403, body: "Event is not active" };
    }

    await doc.ref.update({
      used: true,
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      statusCode: 200,
      body: JSON.stringify({ 
        email: data.email || "", 
        eventId: data.eventId,
        eventName: eventData.name 
      }),
    };

  } catch (err) {
    console.error("Function error:", err);
    return {
      statusCode: 500,
      body: "Server error",
    };
  }
};
