// netlify/functions/adminAnalytics.js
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

// Helper function to calculate answer similarity
function calculateAnswerSimilarity(answers1, answers2) {
  const keys = Object.keys(answers1);
  if (keys.length === 0) return 0;
  
  let matches = 0;
  keys.forEach(key => {
    if (answers1[key] === answers2[key]) {
      matches++;
    }
  });
  
  return (matches / keys.length) * 100;
}

// Helper function to detect suspicious timing patterns
function analyzeTiming(questionTimings) {
  const timings = Object.values(questionTimings || {});
  if (timings.length === 0) return { average: 0, suspicious: false };
  
  const times = timings.map(t => t.timeSpent || 0);
  const average = times.reduce((a, b) => a + b, 0) / times.length;
  
  // Suspicious if many questions answered in < 3 seconds
  const rapidCount = times.filter(t => t < 3000).length;
  const suspicious = rapidCount > times.length * 0.3; // More than 30% rapid
  
  return { average, suspicious, rapidCount };
}

exports.handler = async (event) => {
  console.log("📊 Admin analytics function called");
  
  try {
    const body = JSON.parse(event.body || "{}");
    const { action, token, eventId } = body;
    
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
    
    // GET ANTI-CHEAT ANALYTICS FOR EVENT
    if (action === "getEventAnalytics" && eventId) {
      console.log(`Getting analytics for event: ${eventId}`);
      
      // Get all submissions for this event
      const submissionsSnapshot = await db.collection("submissions")
        .where("eventId", "==", eventId)
        .get();
      
      const analytics = {
        eventId,
        totalSubmissions: submissionsSnapshot.size,
        participants: [],
        suspiciousActivity: {
          highRisk: [],
          mediumRisk: [],
          lowRisk: []
        },
        patterns: {
          tabSwitches: [],
          fullscreenExits: [],
          copyAttempts: [],
          rapidAnswers: [],
          answerChanges: []
        },
        answerSimilarity: [],
        timingAnalysis: {
          average: 0,
          suspicious: []
        },
        deviceFingerprints: {}
      };
      
      const submissionsData = [];
      
      submissionsSnapshot.forEach(doc => {
        const data = doc.data();
        const antiCheatLog = data.antiCheatLog || {};
        const riskScore = antiCheatLog.riskScore || 0;
        
        submissionsData.push({
          token: data.token,
          answers: data.answers || {},
          antiCheatLog: antiCheatLog,
          score: data.score || 0,
          submittedAt: data.submittedAt?.toDate().toISOString() || null
        });
        
        // Categorize by risk
        const participantData = {
          token: data.token,
          riskScore: riskScore,
          violations: {
            tabSwitches: antiCheatLog.tabSwitches || 0,
            fullscreenExits: antiCheatLog.fullscreenExits || 0,
            copyAttempts: antiCheatLog.copyAttempts || 0,
            pasteAttempts: antiCheatLog.pasteAttempts || 0,
            blurEvents: antiCheatLog.blurEvents || 0,
            refreshes: antiCheatLog.refreshes || 0
          },
          patterns: antiCheatLog.suspiciousPatterns || [],
          timing: analyzeTiming(antiCheatLog.questionTimings),
          deviceInfo: antiCheatLog.deviceInfo || {},
          totalTime: antiCheatLog.totalTime || 0,
          idleTime: antiCheatLog.idleTime || 0,
          activeTime: antiCheatLog.totalActiveTime || 0
        };
        
        analytics.participants.push(participantData);
        
        if (riskScore >= 70) {
          analytics.suspiciousActivity.highRisk.push(participantData);
        } else if (riskScore >= 40) {
          analytics.suspiciousActivity.mediumRisk.push(participantData);
        } else if (riskScore >= 20) {
          analytics.suspiciousActivity.lowRisk.push(participantData);
        }
        
        // Track patterns
        if (antiCheatLog.tabSwitches > 0) {
          analytics.patterns.tabSwitches.push({
            token: data.token,
            count: antiCheatLog.tabSwitches
          });
        }
        
        if (antiCheatLog.fullscreenExits > 0) {
          analytics.patterns.fullscreenExits.push({
            token: data.token,
            count: antiCheatLog.fullscreenExits
          });
        }
        
        if (antiCheatLog.copyAttempts > 0) {
          analytics.patterns.copyAttempts.push({
            token: data.token,
            count: antiCheatLog.copyAttempts
          });
        }
        
        // Device fingerprinting
        const deviceKey = JSON.stringify(antiCheatLog.deviceInfo);
        if (!analytics.deviceFingerprints[deviceKey]) {
          analytics.deviceFingerprints[deviceKey] = [];
        }
        analytics.deviceFingerprints[deviceKey].push(data.token);
      });
      
      // Answer similarity analysis
      for (let i = 0; i < submissionsData.length; i++) {
        for (let j = i + 1; j < submissionsData.length; j++) {
          const similarity = calculateAnswerSimilarity(
            submissionsData[i].answers,
            submissionsData[j].answers
          );
          
          if (similarity > 70) {
            analytics.answerSimilarity.push({
              participant1: submissionsData[i].token,
              participant2: submissionsData[j].token,
              similarity: similarity,
              score1: submissionsData[i].score,
              score2: submissionsData[j].score
            });
          }
        }
      }
      
      // Sort by similarity
      analytics.answerSimilarity.sort((a, b) => b.similarity - a.similarity);
      
      // Calculate timing statistics
      const timings = analytics.participants
        .map(p => p.timing.average)
        .filter(t => t > 0);
      
      if (timings.length > 0) {
        analytics.timingAnalysis.average = 
          timings.reduce((a, b) => a + b, 0) / timings.length;
        
        analytics.timingAnalysis.suspicious = analytics.participants
          .filter(p => p.timing.suspicious)
          .map(p => ({
            token: p.token,
            average: p.timing.average,
            rapidCount: p.timing.rapidCount
          }));
      }
      
      // Detect same device usage
      const suspiciousDevices = Object.entries(analytics.deviceFingerprints)
        .filter(([key, tokens]) => tokens.length > 1)
        .map(([key, tokens]) => ({
          device: JSON.parse(key),
          participants: tokens,
          count: tokens.length
        }));
      
      analytics.suspiciousDevices = suspiciousDevices;
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          success: true, 
          analytics 
        })
      };
    }
    
    // GET ALL EVENTS SUMMARY
    if (action === "getAllEventsSummary") {
      const eventsSnapshot = await db.collection("events").get();
      const summary = [];
      
      for (const eventDoc of eventsSnapshot.docs) {
        const eventId = eventDoc.id;
        const eventData = eventDoc.data();
        
        const submissionsSnapshot = await db.collection("submissions")
          .where("eventId", "==", eventId)
          .get();
        
        let highRiskCount = 0;
        let mediumRiskCount = 0;
        let totalViolations = 0;
        
        submissionsSnapshot.forEach(doc => {
          const antiCheatLog = doc.data().antiCheatLog || {};
          const riskScore = antiCheatLog.riskScore || 0;
          
          if (riskScore >= 70) highRiskCount++;
          else if (riskScore >= 40) mediumRiskCount++;
          
          totalViolations += (antiCheatLog.tabSwitches || 0) +
                             (antiCheatLog.fullscreenExits || 0) +
                             (antiCheatLog.copyAttempts || 0);
        });
        
        summary.push({
          eventId,
          eventName: eventData.name,
          totalSubmissions: submissionsSnapshot.size,
          highRisk: highRiskCount,
          mediumRisk: mediumRiskCount,
          totalViolations,
          isActive: eventData.isActive || false
        });
      }
      
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          success: true, 
          summary 
        })
      };
    }
    
    return { 
      statusCode: 400,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({ error: "Unknown action" }) 
    };
    
  } catch (err) {
    console.error("❌ Admin analytics error:", err);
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