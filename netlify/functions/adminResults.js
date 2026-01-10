// netlify/functions/adminResults.js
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

// Helper function to calculate time spent
function calculateTimeSpent(startTime, endTime) {
  if (!startTime || !endTime) return 'N/A';
  
  try {
    const start = startTime.toDate ? startTime.toDate().getTime() : new Date(startTime).getTime();
    const end = endTime.toDate ? endTime.toDate().getTime() : new Date(endTime).getTime();
    
    const diffMs = end - start;
    const hours = Math.floor(diffMs / 3600000);
    const minutes = Math.floor((diffMs % 3600000) / 60000);
    const seconds = Math.floor((diffMs % 60000) / 1000);
    
    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    } else {
      return `${seconds}s`;
    }
  } catch (e) {
    console.error('Error calculating time:', e);
    return 'N/A';
  }
}

exports.handler = async (event) => {
  console.log("📊 Admin results function called");
  
  try {
    const body = JSON.parse(event.body || "{}");
    const { action, token, eventId, submissionId } = body;
    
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
    
    // 1. GET RESULTS FOR EVENT WITH PARTICIPANT DATA
    if (action === "getResults") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      console.log(`Getting results for event: ${eventId}`);
      
      // Get all submissions for this event
      const submissionsSnapshot = await db.collection("submissions")
        .where("eventId", "==", eventId)
        .get();
      
      const results = [];
      let totalScore = 0;
      let totalMaxScore = 0;
      let totalParticipants = 0;
      let autoSubmittedCount = 0;
      
      // Get all participants for this event to match with submissions
      const participantsSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .get();
      
      const participantsMap = {};
      participantsSnapshot.forEach(doc => {
        const data = doc.data();
        participantsMap[data.token] = {
          id: doc.id,
          ...data,
          metadata: data.metadata || {}
        };
      });
      
      submissionsSnapshot.forEach(doc => {
        const data = doc.data();
        const score = data.score || 0;
        const maxScore = data.maxScore || 0;
        const participant = participantsMap[data.token];
        
        // Get start time from participant or submission
        let startTime = data.startedAt || participant?.startedAt;
        let submitTime = data.submittedAt;
        
        // Calculate time spent
        const timeSpent = calculateTimeSpent(startTime, submitTime);
        
        // Format started at
        const startedAt = startTime ? 
          (startTime.toDate ? startTime.toDate().toISOString() : startTime) : 
          null;
        
        results.push({
          id: doc.id,
          token: data.token || doc.id,
          score,
          maxScore,
          percentage: maxScore > 0 ? Math.round((score / maxScore) * 100) : 0,
          autoSubmitted: data.autoSubmitted || false,
          submittedAt: submitTime ? 
            (submitTime.toDate ? submitTime.toDate().toISOString() : submitTime) : 
            null,
          startedAt: startedAt,
          timeSpent: timeSpent,
          name: participant?.metadata?.name || '',
          institution: participant?.metadata?.institution || '',
          className: participant?.metadata?.className || '',
          eventId: data.eventId
        });
        
        totalScore += score;
        totalMaxScore += maxScore;
        totalParticipants++;
        if (data.autoSubmitted) autoSubmittedCount++;
      });
      
      // Sort by score descending
      results.sort((a, b) => b.score - a.score);
      
      // Get event details
      const eventDoc = await db.collection("events").doc(eventId).get();
      const eventData = eventDoc.exists ? eventDoc.data() : {};
      
      // Calculate statistics
      const averageScore = totalParticipants > 0 ? Math.round(totalScore / totalParticipants) : 0;
      const averagePercentage = totalMaxScore > 0 ? Math.round((totalScore / totalMaxScore) * 100) : 0;
      
      const stats = {
        totalParticipants,
        averageScore,
        averagePercentage,
        highestScore: results.length > 0 ? results[0].score : 0,
        lowestScore: results.length > 0 ? results[results.length - 1].score : 0,
        autoSubmittedCount,
        totalSubmissions: totalParticipants
      };
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          results,
          stats,
          event: {
            id: eventId,
            name: eventData.name || "Unknown Event",
            resultVisible: eventData.resultVisible || false
          }
        })
      };
    }
    
    // 2. GET RESULT DETAILS
    if (action === "getResultDetails") {
      if (!submissionId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Submission ID required" }) 
        };
      }
      
      const submissionDoc = await db.collection("submissions").doc(submissionId).get();
      
      if (!submissionDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Submission not found" }) 
        };
      }
      
      const data = submissionDoc.data();
      
      // Get participant details
      let participant = null;
      if (data.token) {
        const participantSnapshot = await db.collection("participants")
          .where("token", "==", data.token)
          .limit(1)
          .get();
        
        if (!participantSnapshot.empty) {
          participant = participantSnapshot.docs[0].data();
        }
      }
      
      // Get start time from participant or submission
      let startTime = data.startedAt || participant?.startedAt;
      let submitTime = data.submittedAt;
      
      // Calculate time spent
      const timeSpent = calculateTimeSpent(startTime, submitTime);
      
      const submission = {
        id: submissionDoc.id,
        ...data,
        score: data.score || 0,
        maxScore: data.maxScore || 0,
        percentage: data.maxScore > 0 ? Math.round((data.score / data.maxScore) * 100) : 0,
        submittedAt: submitTime ? 
          (submitTime.toDate ? submitTime.toDate().toISOString() : submitTime) : 
          null,
        startedAt: startTime ? 
          (startTime.toDate ? startTime.toDate().toISOString() : startTime) : 
          null,
        timeSpent: timeSpent,
        participant: participant ? {
          name: participant.metadata?.name,
          institution: participant.metadata?.institution,
          className: participant.metadata?.className,
          email: participant.email
        } : null
      };
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          submission 
        })
      };
    }
    
    // 3. EXPORT RESULTS (CSV) WITH ENHANCED DATA
    if (action === "exportResults") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      const submissionsSnapshot = await db.collection("submissions")
        .where("eventId", "==", eventId)
        .get();
      
      // Get participants data
      const participantsSnapshot = await db.collection("participants")
        .where("eventId", "==", eventId)
        .get();
      
      const participantsMap = {};
      participantsSnapshot.forEach(doc => {
        const data = doc.data();
        participantsMap[data.token] = {
          metadata: data.metadata || {},
          startedAt: data.startedAt
        };
      });
      
      const results = [];
      submissionsSnapshot.forEach(doc => {
        const data = doc.data();
        const score = data.score || 0;
        const maxScore = data.maxScore || 0;
        const participant = participantsMap[data.token] || {};
        
        // Get start time from participant or submission
        let startTime = data.startedAt || participant.startedAt;
        let submitTime = data.submittedAt;
        
        // Calculate time spent
        const timeSpent = calculateTimeSpent(startTime, submitTime);
        
        // Format started at for CSV
        const startedAtFormatted = startTime ? 
          (startTime.toDate ? startTime.toDate().toLocaleString() : new Date(startTime).toLocaleString()) : 
          'Unknown';
        
        results.push({
          token: data.token || doc.id,
          name: participant.metadata?.name || '',
          institution: participant.metadata?.institution || '',
          className: participant.metadata?.className || '',
          score,
          maxScore,
          percentage: maxScore > 0 ? Math.round((score / maxScore) * 100) : 0,
          autoSubmitted: data.autoSubmitted ? "Yes" : "No",
          submittedAt: submitTime ? 
            (submitTime.toDate ? submitTime.toDate().toLocaleString() : new Date(submitTime).toLocaleString()) : 
            "Unknown",
          timeSpent: timeSpent,
          startedAt: startedAtFormatted
        });
      });
      
      // Sort by score descending
      results.sort((a, b) => b.score - a.score);
      
      // Create CSV with all columns
      let csv = "Rank,Name,Institution,Class,Token,Score,Max Score,Percentage,Auto Submitted,Submitted At,Time Spent,Started At\n";
      results.forEach((r, index) => {
        csv += `${index + 1},"${r.name}","${r.institution}","${r.className}","${r.token}",${r.score},${r.maxScore},${r.percentage}%,"${r.autoSubmitted}","${r.submittedAt}","${r.timeSpent}","${r.startedAt}"\n`;
      });
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="results_${eventId}_${new Date().toISOString().slice(0,10)}.csv"`
        },
        body: csv
      };
    }
    
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Unknown action" }) 
    };
    
  } catch (err) {
    console.error("❌ Admin results error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};