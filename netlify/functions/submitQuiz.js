// netlify/functions/submitQuiz.js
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
  console.log("📤 SubmitQuiz function called");
  
  try {
    const { token, answers, antiCheatLog, autoSubmitted } = JSON.parse(event.body || "{}");

    console.log("🔑 Token:", token);
    console.log("📝 Answers count:", Object.keys(answers || {}).length);

    if (!token || !answers) {
      return { 
        statusCode: 400, 
        body: JSON.stringify({ success: false, error: "Invalid submission" }) 
      };
    }

    // 1. Get participant
    const participantSnap = await db
      .collection("participants")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (participantSnap.empty) {
      console.log("❌ Participant not found");
      return { 
        statusCode: 404, 
        body: JSON.stringify({ success: false, error: "Participant not found" }) 
      };
    }

    const participantDoc = participantSnap.docs[0];
    const participantData = participantDoc.data();
    const eventId = participantData.eventId;
    const participantId = participantDoc.id;

    console.log("✅ Found participant:", participantId, "for event:", eventId);

    // 2. Check for existing submission
    const submissionRef = db.collection("submissions").doc(token);
    const existing = await submissionRef.get();
    if (existing.exists) {
      console.log("⚠️ Submission already exists for token:", token);
      return { 
        statusCode: 403, 
        body: JSON.stringify({ success: false, error: "Already submitted" }) 
      };
    }

    // 3. Calculate score using NEW structure
    let score = 0;
    let maxScore = 0;
    const detailedResults = {};

    console.log("📊 Fetching questions for scoring...");
    const questionsSnap = await db
      .collection("questions")
      .where("eventId", "==", eventId)
      .get();

    console.log(`📊 Found ${questionsSnap.size} questions for scoring`);

    questionsSnap.forEach((doc) => {
      const q = doc.data();
      const qid = doc.id;
      
      // Calculate max score
      const questionMarks = q.marks || 1;
      maxScore += questionMarks;
      
      // Find correct option index in NEW structure
      const correctIndex = q.options.findIndex(opt => opt.correct);
      const userAnswer = answers[qid];
      
      // Check if answer is correct
      const isCorrect = userAnswer === correctIndex;
      detailedResults[qid] = isCorrect;
      
      if (isCorrect) {
        score += questionMarks;
      }
      
      console.log(`Q${qid}: User: ${userAnswer}, Correct: ${correctIndex}, Marks: ${questionMarks}, Correct?: ${isCorrect}`);
    });

    console.log("🎯 Score calculated:", score, "/", maxScore);

    // 4. Get start time from participant
    const startedAt = participantData.startedAt || admin.firestore.FieldValue.serverTimestamp();

    // 5. Save submission
    const submissionData = {
      eventId,
      participantId,
      token,
      answers,
      score,
      maxScore,
      detailedResults,
      antiCheatLog: antiCheatLog || {},
      startedAt: startedAt,
      submittedAt: admin.firestore.FieldValue.serverTimestamp(),
      autoSubmitted: autoSubmitted || false
    };

    await submissionRef.set(submissionData);
    console.log("💾 Submission saved successfully");

    return { 
      statusCode: 200, 
      body: JSON.stringify({ 
        success: true,
        score,
        maxScore 
      }) 
    };
    
  } catch (err) {
    console.error("❌ Submit error:", err);
    console.error("Error stack:", err.stack);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        success: false, 
        error: err.message,
        stack: err.stack
      }) 
    };
  }
};
