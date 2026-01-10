// netlify/functions/adminEvents.js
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
  console.log("📋 Admin events function called");
  
  try {
    const { action, token, eventData, eventId } = JSON.parse(event.body || "{}");
    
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
    
    // 1. GET EVENTS
    if (action === "getEvents") {
      console.log("📊 Getting all events...");
      
      const eventsSnapshot = await db.collection("events")
        .orderBy("createdAt", "desc")
        .get();
      
      const events = [];
      eventsSnapshot.forEach(doc => {
        const data = doc.data();
        events.push({
          id: doc.id,
          ...data,
          startDate: data.startDate?.toDate()?.toISOString() || null,
          endDate: data.endDate?.toDate()?.toISOString() || null,
          createdAt: data.createdAt?.toDate()?.toISOString() || null
        });
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, events })
      };
    }
    
    // 2. GET SINGLE EVENT
    if (action === "getEvent") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      const eventDoc = await db.collection("events").doc(eventId).get();
      
      if (!eventDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Event not found" }) 
        };
      }
      
      const data = eventDoc.data();
      const event = {
        id: eventDoc.id,
        ...data,
        startDate: data.startDate?.toDate()?.toISOString() || null,
        endDate: data.endDate?.toDate()?.toISOString() || null,
        createdAt: data.createdAt?.toDate()?.toISOString() || null
      };
      
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, event })
      };
    }
    
    // 3. CREATE EVENT
    if (action === "createEvent") {
      if (!eventData) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event data required" }) 
        };
      }
      
      // Validate required fields
      const required = ["name", "duration", "maxParticipants"];
      for (const field of required) {
        if (!eventData[field]) {
          return { 
            statusCode: 400, 
            body: JSON.stringify({ error: `Missing required field: ${field}` }) 
          };
        }
      }
      
      const eventRef = await db.collection("events").add({
        ...eventData,
        startDate: eventData.startDate ? admin.firestore.Timestamp.fromDate(new Date(eventData.startDate)) : null,
        endDate: eventData.endDate ? admin.firestore.Timestamp.fromDate(new Date(eventData.endDate)) : null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        isActive: eventData.isActive || false,
        resultVisible: eventData.resultVisible || false
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Event created successfully",
          eventId: eventRef.id 
        })
      };
    }
    
    // 4. UPDATE EVENT
    if (action === "updateEvent") {
      if (!eventId || !eventData) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID and data required" }) 
        };
      }
      
      const eventRef = db.collection("events").doc(eventId);
      const eventDoc = await eventRef.get();
      
      if (!eventDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Event not found" }) 
        };
      }
      
      const updateData = {
        ...eventData,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };
      
      // Convert dates if present
      if (eventData.startDate) {
        updateData.startDate = admin.firestore.Timestamp.fromDate(new Date(eventData.startDate));
      }
      if (eventData.endDate) {
        updateData.endDate = admin.firestore.Timestamp.fromDate(new Date(eventData.endDate));
      }
      
      await eventRef.update(updateData);
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Event updated successfully" 
        })
      };
    }
    
// 5. DELETE EVENT
if (action === "deleteEvent") {
  console.log("Delete event called with eventId:", eventId);
  
  if (!eventId) {
    console.error("No eventId provided");
    return { 
      statusCode: 400, 
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ error: "Event ID required" }) 
    };
  }
  
  const eventRef = db.collection("events").doc(eventId);
  const eventDoc = await eventRef.get();
  
  if (!eventDoc.exists) {
    console.error("Event not found:", eventId);
    return { 
      statusCode: 404,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ error: "Event not found" }) 
    };
  }
  
  // Delete questions
  const questionsSnapshot = await db.collection("questions")
    .where("eventId", "==", eventId)
    .get();
  
  if (!questionsSnapshot.empty) {
    const batch = db.batch();
    questionsSnapshot.forEach(doc => {
      batch.delete(doc.ref);
    });
    await batch.commit();
    console.log(`Deleted ${questionsSnapshot.size} questions`);
  }
  
  // Delete participants
  const participantsSnapshot = await db.collection("participants")
    .where("eventId", "==", eventId)
    .get();
  
  if (!participantsSnapshot.empty) {
    const batch = db.batch();
    participantsSnapshot.forEach(doc => {
      batch.delete(doc.ref);
    });
    await batch.commit();
    console.log(`Deleted ${participantsSnapshot.size} participants`);
  }
  
  // Delete submissions
  const submissionsSnapshot = await db.collection("submissions")
    .where("eventId", "==", eventId)
    .get();
  
  if (!submissionsSnapshot.empty) {
    const batch = db.batch();
    submissionsSnapshot.forEach(doc => {
      batch.delete(doc.ref);
    });
    await batch.commit();
    console.log(`Deleted ${submissionsSnapshot.size} submissions`);
  }
  
  // Finally delete the event
  await eventRef.delete();
  console.log("Event deleted successfully:", eventId);
  
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    },
    body: JSON.stringify({ 
      success: true, 
      message: "Event and all related data deleted successfully" 
    })
  };
}
    
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Unknown action" }) 
    };
    
  } catch (err) {
    console.error("❌ Admin events error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};