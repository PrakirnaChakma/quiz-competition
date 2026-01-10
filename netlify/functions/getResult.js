// netlify/functions/getResult.js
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
  try {
    const token = event.queryStringParameters?.token;
    if (!token) {
      return { statusCode: 400, body: "Missing token" };
    }

    // Get submission
    const submissionSnap = await db.collection("submissions").doc(token).get();
    if (!submissionSnap.exists) {
      return { statusCode: 404, body: "No submission found" };
    }

    const submission = submissionSnap.data();
    const eventId = submission.eventId;

    // Fetch only questions for this specific event
    const questionsSnap = await db.collection("questions")
      .where("eventId", "==", eventId)
      .get();
    
    const questions = [];
    const questionMap = {};

    questionsSnap.forEach(doc => {
      const q = doc.data();
      // Find correct option index
      const correctIndex = q.options.findIndex(opt => opt.correct);
      
      // Extract option texts (array of strings) for compatibility
      const optionTexts = q.options.map(opt => opt.text);
      
      const question = {
        id: doc.id,
        question: q.text,
        options: optionTexts,
        correctIndex: correctIndex,
        marks: q.marks || 1,
        image: q.image || "",
        optionsWithImages: q.options // Keep full option objects for detailed display
      };
      
      questions.push(question);
      questionMap[doc.id] = question;
    });

    // Get event details
    const eventDoc = await db.collection("events").doc(eventId).get();
    const eventData = eventDoc.exists ? eventDoc.data() : {};


    // Check if results are visible
    if (eventDoc.exists) {
      const eventData = eventDoc.data();
      if (!eventData.resultVisible) {
        return {
          statusCode: 200,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
          body: JSON.stringify({
          resultsHidden: true,
          message: eventData.resultsHiddenMessage || "Results are not yet visible. Please check back later.",
          image: eventData.resultsHiddenImage || "",
          eventName: eventData.name || "Quiz"
       })
      };
    }
  }

    return {
      statusCode: 200,
      body: JSON.stringify({
        score: submission.score,
        maxScore: submission.maxScore,
        answers: submission.answers,
        detailedResults: submission.detailedResults,
        questions,
        event: eventData,
        submissionId: token
      })
    };

  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: "Server error" };
  }
};
