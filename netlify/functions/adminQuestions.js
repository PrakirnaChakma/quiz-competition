// netlify/functions/adminQuestions.js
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
  console.log("❓ Admin questions function called");
  
  try {
    const { action, token, questionData, questionId, eventId } = JSON.parse(event.body || "{}");
    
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
    
    // 1. GET QUESTIONS FOR EVENT
    if (action === "getQuestions") {
      if (!eventId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID required" }) 
        };
      }
      
      console.log(`📚 Getting questions for event: ${eventId}`);
      
      const questionsSnapshot = await db.collection("questions")
        .where("eventId", "==", eventId)
        .orderBy("order")
        .get();
      
      const questions = [];
      questionsSnapshot.forEach(doc => {
        const data = doc.data();
        questions.push({
          id: doc.id,
          ...data,
          createdAt: data.createdAt?.toDate()?.toISOString() || null
        });
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, questions })
      };
    }
    
    // 2. GET SINGLE QUESTION
    if (action === "getQuestion") {
      if (!questionId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Question ID required" }) 
        };
      }
      
      const questionDoc = await db.collection("questions").doc(questionId).get();
      
      if (!questionDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Question not found" }) 
        };
      }
      
      const data = questionDoc.data();
      const question = {
        id: questionDoc.id,
        ...data,
        createdAt: data.createdAt?.toDate()?.toISOString() || null
      };
      
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, question })
      };
    }
    
    // 3. CREATE QUESTION
if (action === "createQuestion") {
  console.log("Creating question with data:", JSON.stringify(questionData).substring(0, 200));
  console.log("Event ID:", eventId);
  
  if (!questionData) {
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Question data required" }) 
    };
  }
  
  // For global questions, eventId is optional
  const isGlobal = !eventId || questionData.isGlobal;
  
  // If not global, eventId is required
  if (!isGlobal && !eventId) {
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Event ID required for non-global questions" }) 
    };
  }
  
  // Validate required fields
  const required = ["text", "options", "category"];
  for (const field of required) {
    if (!questionData[field]) {
      console.log(`Missing field: ${field}`);
      return { 
        statusCode: 400, 
        body: JSON.stringify({ error: `Missing required field: ${field}` }) 
      };
    }
  }
  
  // Validate options
  if (!Array.isArray(questionData.options)) {
    console.log("Options is not an array:", questionData.options);
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Options must be an array" }) 
    };
  }
  
  if (questionData.options.length < 2) {
    console.log("Not enough options:", questionData.options.length);
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Question must have at least 2 options" }) 
    };
  }
  
  // Check that exactly one option is marked as correct
  const correctOptions = questionData.options.filter(opt => opt && opt.correct === true);
  if (correctOptions.length !== 1) {
    console.log("Correct options count:", correctOptions.length);
    return { 
      statusCode: 400, 
      body: JSON.stringify({ 
        error: `Exactly one option must be marked as correct. Found: ${correctOptions.length}` 
      }) 
    };
  }
  
  // Verify event exists if not global
  if (!isGlobal) {
    try {
      const eventDoc = await db.collection("events").doc(eventId).get();
      if (!eventDoc.exists) {
        console.log("Event not found:", eventId);
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Event not found" }) 
        };
      }
    } catch (err) {
      console.error("Error checking event:", err);
      return { 
        statusCode: 500, 
        body: JSON.stringify({ error: "Error validating event: " + err.message }) 
      };
    }
  }
  
  // Clean up the question data before saving
  const cleanedOptions = questionData.options.map(opt => ({
    text: String(opt.text || ''),
    image: String(opt.image || ''),
    correct: Boolean(opt.correct)
  }));
  
  try {
    const questionRef = await db.collection("questions").add({
      text: String(questionData.text),
      options: cleanedOptions,
      category: String(questionData.category),
      eventId: isGlobal ? null : eventId,
      isGlobal: Boolean(isGlobal),
      order: parseInt(questionData.order) || 0,
      marks: parseInt(questionData.marks) || 1,
      difficulty: String(questionData.difficulty || "medium"),
      image: String(questionData.image || ''),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    console.log("Question created successfully:", questionRef.id);
    
    return {
      statusCode: 200,
      body: JSON.stringify({ 
        success: true, 
        message: isGlobal ? "Global question created successfully" : "Question created successfully",
        questionId: questionRef.id 
      })
    };
  } catch (err) {
    console.error("Error creating question:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Failed to create question",
        details: err.message 
      }) 
    };
  }
}
    
    // 4. UPDATE QUESTION
    if (action === "updateQuestion") {
      if (!questionId || !questionData) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Question ID and data required" }) 
        };
      }
      
      const questionRef = db.collection("questions").doc(questionId);
      const questionDoc = await questionRef.get();
      
      if (!questionDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Question not found" }) 
        };
      }
      
      // Validate options if being updated
      if (questionData.options) {
        if (!Array.isArray(questionData.options) || questionData.options.length < 2) {
          return { 
            statusCode: 400, 
            body: JSON.stringify({ error: "Question must have at least 2 options" }) 
          };
        }
        
        const correctOptions = questionData.options.filter(opt => opt.correct);
        if (correctOptions.length !== 1) {
          return { 
            statusCode: 400, 
            body: JSON.stringify({ error: "Exactly one option must be marked as correct" }) 
          };
        }
      }
      
      await questionRef.update({
        ...questionData,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Question updated successfully" 
        })
      };
    }
    
    // 5. DELETE QUESTION
    if (action === "deleteQuestion") {
      if (!questionId) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Question ID required" }) 
        };
      }
      
      const questionRef = db.collection("questions").doc(questionId);
      const questionDoc = await questionRef.get();
      
      if (!questionDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Question not found" }) 
        };
      }
      
      await questionRef.delete();
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: "Question deleted successfully" 
        })
      };
    }
    
    // 6. BULK IMPORT QUESTIONS
    if (action === "bulkImport") {
      if (!eventId || !Array.isArray(questionData)) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Event ID and questions array required" }) 
        };
      }
      
      const batch = db.batch();
      let successCount = 0;
      let errorCount = 0;
      
      for (let i = 0; i < questionData.length; i++) {
        const q = questionData[i];
        
        // Validate question
        if (!q.text || !q.options || !q.category) {
          errorCount++;
          continue;
        }
        
        // Validate options
        const correctOptions = q.options.filter(opt => opt.correct);
        if (correctOptions.length !== 1) {
          errorCount++;
          continue;
        }
        
        const questionRef = db.collection("questions").doc();
        batch.set(questionRef, {
          ...q,
          eventId,
          order: q.order || i,
          marks: q.marks || 1,
          difficulty: q.difficulty || "medium",
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        
        successCount++;
      }
      
      await batch.commit();
      
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true, 
          message: `Bulk import completed: ${successCount} added, ${errorCount} failed`,
          imported: successCount,
          failed: errorCount
        })
      };
    }
    
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Unknown action" }) 
    };
    
  } catch (err) {
    console.error("❌ Admin questions error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};