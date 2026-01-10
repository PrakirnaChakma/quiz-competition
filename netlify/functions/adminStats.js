// netlify/functions/adminStats.js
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
  console.log("📈 Admin stats function called");
  
  try {
    const { token } = JSON.parse(event.body || "{}");
    
    if (!token) {
      return { 
        statusCode: 401, 
        body: JSON.stringify({ error: "Authentication required" }) 
      };
    }
    
    // Verify admin session
    const sessionRef = db.collection("admin_sessions").doc(token);
    const sessionDoc = await sessionRef.get();
    
    if (!sessionDoc.exists) {
      return { 
        statusCode: 401, 
        body: JSON.stringify({ error: "Invalid session" }) 
      };
    }
    
    // Check if session expired
    const sessionData = sessionDoc.data();
    if (sessionData.expiresAt < Date.now()) {
      await sessionRef.delete();
      return { 
        statusCode: 401, 
        body: JSON.stringify({ error: "Session expired" }) 
      };
    }
    
    // Get all events
    const eventsSnapshot = await db.collection("events")
      .orderBy("createdAt", "desc")
      .limit(10)
      .get();
    
    const events = [];
    eventsSnapshot.forEach(doc => {
      const data = doc.data();
      events.push({
        id: doc.id,
        name: data.name,
        isActive: data.isActive || false,
        createdAt: data.createdAt?.toDate()?.toISOString() || null
      });
    });
    
    // Get total counts
    const eventsCount = (await db.collection("events").get()).size;
    const questionsCount = (await db.collection("questions").get()).size;
    const participantsCount = (await db.collection("participants").get()).size;
    const submissionsCount = (await db.collection("submissions").get()).size;
    
    // Get recent submissions (last 24 hours)
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    
    const recentSubmissions = await db.collection("submissions")
      .where("submittedAt", ">", admin.firestore.Timestamp.fromDate(yesterday))
      .get();
    
    const stats = {
      total: {
        events: eventsCount,
        questions: questionsCount,
        participants: participantsCount,
        submissions: submissionsCount
      },
      recent: {
        submissions24h: recentSubmissions.size
      },
      events
    };
    
    return {
      statusCode: 200,
      body: JSON.stringify({ 
        success: true, 
        stats
      })
    };
    
  } catch (err) {
    console.error("❌ Admin stats error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};