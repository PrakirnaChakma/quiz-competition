// netlify/functions/getQuestions.js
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
  console.log("🔑 getQuestions function called");
  
  try {
    // Get token from either query string or body
    let token;
    
    if (event.httpMethod === "GET") {
      token = event.queryStringParameters?.token;
    } else if (event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      token = body.token;
    }
    
    console.log("🔑 Token received:", token);
    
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

    // 1. Find participant
    console.log("🔍 Looking for participant with token:", token);
    const participantSnap = await db
      .collection("participants")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (participantSnap.empty) {
      console.log("❌ Participant not found for token:", token);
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
    console.log("✅ Found participant for event:", eventId);

    // 2. Get questions for this event
    console.log("📚 Fetching questions for event:", eventId);
    const questionsSnap = await db
      .collection("questions")
      .where("eventId", "==", eventId)
      .orderBy("order")
      .get();

    console.log(`📊 Found ${questionsSnap.size} questions`);

    // 3. Transform questions with full option objects
    const questions = questionsSnap.docs.map(doc => {
      const data = doc.data();
      
      // Find correct option index
      const correctIndex = data.options.findIndex(opt => opt.correct);
       
      return {
        id: doc.id,
        question: data.text,  // Map "text" to "question"
        options: data.options, // Send option objects with text and image
        correctIndex: correctIndex,
        image: data.image || "",
        marks: data.marks || 1
      };
    });

    console.log("✅ Transformed questions to old structure");

    // 4. Get event details for instructions
    console.log("📋 Getting event details for instructions");
    const eventDoc = await db.collection("events").doc(eventId).get();
    const eventData = eventDoc.exists ? eventDoc.data() : {};
    
    console.log("🎯 Event instructions:", eventData.instructions || "No instructions");

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        questions,
        eventId,
        instructions: eventData.instructions || ""
      })
    };

  } catch (err) {
    console.error("❌ getQuestions error:", err);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        error: "Failed to load questions",
        details: err.message 
      })
    };
  }
};
