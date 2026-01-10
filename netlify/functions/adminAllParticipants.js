
// netlify/functions/adminAllParticipants.js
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
  console.log("👥 Admin all participants function called");
  
  try {
    const body = JSON.parse(event.body || "{}");
    const { action, token } = body;
    
    if (!token) {
      return { 
        statusCode: 401, 
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Authentication required" }) 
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
        body: JSON.stringify({ error: "Invalid session" }) 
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
    
    // SIMPLIFIED: Only handle getting all participants for now
    if (action === "getAllParticipants" || !action) {
      console.log("Fetching all participants...");
      
      // Get all participants
      const participantsSnapshot = await db.collection("participants").get();
      const allParticipants = [];
      
      // Get all events for mapping
      const eventsSnapshot = await db.collection("events").get();
      const eventsMap = {};
      eventsSnapshot.forEach(doc => {
        eventsMap[doc.id] = doc.data();
      });
      
      participantsSnapshot.forEach(doc => {
        const data = doc.data();
        const eventData = eventsMap[data.eventId] || {};
        
        allParticipants.push({
          id: doc.id,
          ...data,
          eventName: eventData.name || "Unknown Event",
          eventId: data.eventId || "unknown",
          startedAt: data.startedAt ? data.startedAt.toDate().toISOString() : null,
          createdAt: data.createdAt ? data.createdAt.toDate().toISOString() : null,
          used: data.used || false,
          email: data.email || "No email",
          token: data.token || "No token",
          metadata: data.metadata || {}
        });
      });
      
      // Sort by creation date (newest first)
      allParticipants.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      
      // Calculate basic statistics
      const totalParticipants = allParticipants.length;
      const activeParticipants = allParticipants.filter(p => p.used).length;
      
      // Extract unique institutions from metadata
      const institutions = [...new Set(allParticipants
        .filter(p => p.metadata && p.metadata.institution)
        .map(p => p.metadata.institution)
      )];
      
      // Get unique classes
      const classes = [...new Set(allParticipants
        .filter(p => p.metadata && p.metadata.className)
        .map(p => p.metadata.className)
      )];
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          success: true, 
          participants: allParticipants,
          stats: {
            total: totalParticipants,
            active: activeParticipants,
            institutions: institutions.length,
            tokensGenerated: totalParticipants,
            classes: classes.length
          },
          institutions,
          classes,
          events: Object.keys(eventsMap).map(id => ({ 
            id, 
            name: eventsMap[id].name || id 
          }))
        })
      };
    }
    
    // Handle other actions
    if (action === "deleteParticipantProfile") {
      const { participantId } = body;
      
      if (!participantId) {
        return { 
          statusCode: 400, 
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
          body: JSON.stringify({ error: "Participant ID required" }) 
        };
      }
      
      await db.collection("participants").doc(participantId).delete();
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          success: true,
          message: "Participant deleted successfully"
        })
      };
    }
    
    // Bulk import placeholder
    if (action === "bulkImport") {
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          success: true,
          message: "Bulk import feature not yet implemented"
        })
      };
    }
    
    return { 
      statusCode: 400, 
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ 
        error: "Unknown action",
        availableActions: ["getAllParticipants", "deleteParticipantProfile", "bulkImport"]
      }) 
    };
    
  } catch (err) {
    console.error("❌ Admin all participants error:", err);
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
