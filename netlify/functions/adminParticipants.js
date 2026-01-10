// netlify/functions/adminParticipants.js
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
  console.log("👥 Admin participants function called");
  
  try {
    const body = JSON.parse(event.body || "{}");
    const { action, token, eventId, email, customToken, metadata } = body;
    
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
    
    // Check session expiry
    const sessionData = sessionDoc.data();
    if (sessionData.expiresAt < Date.now()) {
      await sessionRef.delete();
      return { 
        statusCode: 401, 
        body: JSON.stringify({ error: "Session expired" }) 
      };
    }
    
    // 1. GET PARTICIPANTS FOR EVENT
    if (action === "getParticipants") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      console.log(`Getting participants for event: ${eventId}`);
      
      // Get all participants for this event
      const participantsSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .get();
      
      const participants = [];
      participantsSnapshot.forEach(doc => {
        const data = doc.data();
        participants.push({
          id: doc.id,
          ...data,
          startedAt: data.startedAt ? data.startedAt.toDate().toISOString() : null,
          createdAt: data.createdAt ? data.createdAt.toDate().toISOString() : null,
          metadata: data.metadata || {}
        });
      });
      
      // Sort by createdAt descending
      participants.sort((a, b) => {
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          participants 
        })
      };
    }
    
    // 2. GENERATE TOKEN FOR EMAIL WITH METADATA
    if (action === "generateTokenForEmail") {
      if (!eventId || !email) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID and email required" }) 
        };
      }
      
      // Check if email already has a token for this event
      const existingSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .where("email", "==", email.toLowerCase())
        .limit(1)
        .get();
      
      if (!existingSnapshot.empty) {
        const existing = existingSnapshot.docs[0].data();
        return {
          statusCode: 200,
          body: JSON.stringify({ 
            success: true, 
            message: "Token already exists",
            token: existing.token,
            participantId: existingSnapshot.docs[0].id
          })
        };
      }
      
      // Generate token
      const tokenValue = customToken || Math.random().toString(36).substring(2, 15);
      
      const participantRef = await db.collection("participants").add({
        eventId,
        email: email.toLowerCase(),
        token: tokenValue,
        used: false,
        startedAt: null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        metadata: {
          ...metadata,
          generatedBy: "admin",
          generatedAt: new Date().toISOString()
        }
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Token generated successfully",
          token: tokenValue,
          participantId: participantRef.id
        })
      };
    }
    
    // 3. BULK GENERATE TOKENS WITH METADATA
    if (action === "bulkGenerateTokens") {
      const { tokensData } = body;
      
      if (!Array.isArray(tokensData)) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Tokens data must be an array" }) 
        };
      }
      
      const batch = db.batch();
      const results = [];
      
      for (const tokenData of tokensData) {
        const { email, customToken: customTokenValue, metadata: tokenMetadata } = tokenData;
        
        if (!email) continue;
        
        // Check if email already exists for this event
        const existingSnapshot = await db.collection("participants")
          .where("eventId", "==", eventId)
          .where("email", "==", email.toLowerCase())
          .limit(1)
          .get();
        
        if (!existingSnapshot.empty) {
          results.push({
            email,
            success: false,
            message: "Already exists",
            token: existingSnapshot.docs[0].data().token
          });
          continue;
        }
        
        const tokenValue = customTokenValue || Math.random().toString(36).substring(2, 15);
        const participantRef = db.collection("participants").doc();
        
        batch.set(participantRef, {
          eventId,
          email: email.toLowerCase(),
          token: tokenValue,
          used: false,
          startedAt: null,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          metadata: {
            ...tokenMetadata,
            generatedBy: "admin",
            generatedAt: new Date().toISOString()
          }
        });
        
        results.push({
          email,
          success: true,
          token: tokenValue
        });
      }
      
      await batch.commit();
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Tokens generated successfully",
          results
        })
      };
    }
    
    // 4. DELETE UNUSED TOKENS
    if (action === "bulkDeleteUnused") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      console.log(`Deleting unused tokens for event: ${eventId}`);
      
      // Get unused participants
      const participantsSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .where("used", "==", false)
        .get();
      
      let deletedCount = 0;
      const batch = db.batch();
      
      participantsSnapshot.forEach(doc => {
        batch.delete(doc.ref);
        deletedCount++;
      });
      
      await batch.commit();
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          deleted: deletedCount,
          message: `Deleted ${deletedCount} unused tokens`
        })
      };
    }
    
    // 5. UPDATE PARTICIPANT METADATA
    if (action === "updateParticipantMetadata") {
      const { participantId, metadata: newMetadata } = body;
      
      if (!participantId || !newMetadata) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Participant ID and metadata required" }) 
        };
      }
      
      const participantRef = db.collection("participants").doc(participantId);
      const participantDoc = await participantRef.get();
      
      if (!participantDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Participant not found" }) 
        };
      }
      
      const currentData = participantDoc.data();
      const updatedMetadata = {
        ...(currentData.metadata || {}),
        ...newMetadata,
        lastUpdated: new Date().toISOString()
      };
      
      await participantRef.update({
        metadata: updatedMetadata
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true,
          message: "Participant metadata updated"
        })
      };
    }
    
        // 3. DELETE PARTICIPANT
    if (action === "deleteParticipant") {
      const { participantId } = body;
     
      if (!participantId) {
        return {
          statusCode: 400,
          body: JSON.stringify({ error: "Participant ID required" })
        };
      }
     
      await db.collection("participants").doc(participantId).delete();
     
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: true,
          message: "Participant deleted successfully"
        })
      };
    }
   
    // 4. EXPORT TOKENS (CSV)
    if (action === "exportTokens") {
      if (!eventId) {
        return {
          statusCode: 400,
          body: JSON.stringify({ error: "Event ID required" })
        };
      }
     
      const participantsSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .get();
     
      const participants = [];
      participantsSnapshot.forEach(doc => {
        const data = doc.data();
        participants.push({
          token: data.token || "",
          email: data.email || "",
          used: data.used ? "Yes" : "No",
          startedAt: data.startedAt ? data.startedAt.toDate().toLocaleString() : "Not started",
          createdAt: data.createdAt ? data.createdAt.toDate().toLocaleString() : ""
        });
      });
     
      // Create CSV
      let csv = "Token,Email,Used,Started At,Created At\n";
      participants.forEach(p => {
        csv += `"${p.token}","${p.email}","${p.used}","${p.startedAt}","${p.createdAt}"\n`;
      });
     
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="tokens_${eventId}.csv"`
        },
        body: csv
      };
    }
    
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Unknown action" }) 
    };
    
  } catch (err) {
    console.error("❌ Admin participants error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};
