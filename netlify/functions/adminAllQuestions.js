// netlify/functions/adminAllQuestions.js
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
  console.log("📚 Admin all questions function called");
  
  // Handle CORS preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      },
      body: '',
    };
  }
  
  try {
    // Parse the request body
    let body = {};
    try {
      if (event.body) {
        body = JSON.parse(event.body);
      }
    } catch (e) {
      console.error('Error parsing body:', e);
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Invalid JSON in request body" })
      };
    }
    
    const { action, token } = body;
    
    console.log("Received request:", { action, token: token ? 'present' : 'missing' });
    
    // Check for token
    if (!token) {
      return {
        statusCode: 401,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({
          error: "Authentication token required",
          received: false
        })
      };
    }
    
    // Verify admin session
    const sessionRef = db.collection("admin_sessions").doc(token);
    const sessionDoc = await sessionRef.get();
    
    if (!sessionDoc.exists) {
      return {
        statusCode: 401,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Invalid session token" })
      };
    }
    
    // Check session expiry
    const sessionData = sessionDoc.data();
    if (sessionData.expiresAt < Date.now()) {
      await sessionRef.delete();
      return {
        statusCode: 401,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Session expired" })
      };
    }
    
    // Get all questions
    console.log("Fetching all questions...");
    const questionsSnapshot = await db.collection("questions").get();
    const questions = [];
    
    // Get all events for mapping
    const eventsSnapshot = await db.collection("events").get();
    const eventsMap = {};
    eventsSnapshot.forEach(doc => {
      eventsMap[doc.id] = doc.data();
    });
    
    questionsSnapshot.forEach(doc => {
      const data = doc.data();
      const eventData = eventsMap[data.eventId] || {};
      
      questions.push({
        id: doc.id,
        ...data,
        eventId: data.eventId,
        eventName: eventData.name || "Unknown Event",
        eventActive: eventData.isActive || false,
        createdAt: data.createdAt ? data.createdAt.toDate().toISOString() : null,
        marks: data.marks || 1,
        order: data.order || 0,
        difficulty: data.difficulty || "medium",
        category: data.category || "Uncategorized",
        text: data.text || "",
        image: data.image || "",
        options: data.options || []
      });
    });
    
    // Sort by creation date (newest first)
    questions.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    
    // Calculate statistics
    const categories = [...new Set(questions.map(q => q.category))];
    const eventsWithQuestions = [...new Set(questions.map(q => q.eventId))];
    const totalMarks = questions.reduce((sum, q) => sum + (q.marks || 1), 0);
    
    const stats = {
      total: questions.length,
      categories: categories.length,
      events: eventsWithQuestions.length,
      totalMarks: totalMarks,
      byDifficulty: {
        easy: questions.filter(q => q.difficulty === 'easy').length,
        medium: questions.filter(q => q.difficulty === 'medium').length,
        hard: questions.filter(q => q.difficulty === 'hard').length
      },
      byCategory: {}
    };
    
    // Count by category
    questions.forEach(q => {
      stats.byCategory[q.category] = (stats.byCategory[q.category] || 0) + 1;
    });
    
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({
        success: true,
        questions,
        stats,
        categories,
        events: Object.keys(eventsMap).map(id => ({
          id,
          name: eventsMap[id].name || id,
          isActive: eventsMap[id].isActive || false
        }))
      })
    };
    
  } catch (err) {
    console.error("❌ Admin all questions error:", err);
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