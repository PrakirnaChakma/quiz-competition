// netlify/functions/adminAuth.js
const admin = require("firebase-admin");
const crypto = require("crypto");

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
  console.log("🔐 Admin auth function called");
  
  try {
    // Only allow POST requests
    if (event.httpMethod !== "POST") {
      return { 
        statusCode: 405, 
        body: JSON.stringify({ error: "Method not allowed" }) 
      };
    }

    const { action, password, newPassword, token, currentPassword } = JSON.parse(event.body || "{}");

    if (!action) {
      return { 
        statusCode: 400, 
        body: JSON.stringify({ error: "Missing action" }) 
      };
    }

    // 1. LOGIN (using base64)
    if (action === "login") {
      if (!password) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Password required" }) 
        };
      }

      const adminRef = db.collection("admin").doc("settings");
      const adminDoc = await adminRef.get();
      
      if (!adminDoc.exists) {
        return { 
          statusCode: 404, 
          body: JSON.stringify({ error: "Admin not initialized" }) 
        };
      }

      const adminData = adminDoc.data();
      
      // Check if account is locked
      if (adminData.lockedUntil && adminData.lockedUntil.toMillis() > Date.now()) {
        const lockTime = Math.ceil((adminData.lockedUntil.toMillis() - Date.now()) / 60000);
        return { 
          statusCode: 423, 
          body: JSON.stringify({ 
            error: `Account locked. Try again in ${lockTime} minutes` 
          }) 
        };
      }

      // SIMPLE BASE64 COMPARISON
      const inputBase64 = Buffer.from(password).toString('base64');
      
      if (inputBase64 === adminData.passwordHash) {
        // Successful login
        await adminRef.update({
          lastLogin: admin.firestore.FieldValue.serverTimestamp(),
          loginAttempts: 0,
          lockedUntil: null
        });

        // Generate session token
        const sessionToken = crypto.randomBytes(32).toString("hex");
        const expiresAt = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
        
        // Store session
        await db.collection("admin_sessions").doc(sessionToken).set({
          adminId: "admin",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          expiresAt: expiresAt,
          userAgent: event.headers["user-agent"] || "unknown"
        });

        return {
          statusCode: 200,
          body: JSON.stringify({ 
            success: true,
            token: sessionToken,
            expiresAt: expiresAt
          })
        };
      } else {
        // Failed login - increment attempts
        const attempts = (adminData.loginAttempts || 0) + 1;
        let updateData = { loginAttempts: attempts };
        
        // Lock account after 5 failed attempts
        if (attempts >= 5) {
          updateData.lockedUntil = admin.firestore.Timestamp.fromMillis(Date.now() + (30 * 60 * 1000)); // 30 minutes
        }
        
        await adminRef.update(updateData);
        
        return { 
          statusCode: 401, 
          body: JSON.stringify({ 
            error: "Invalid password",
            attemptsLeft: Math.max(0, 5 - attempts)
          }) 
        };
      }
    }

    // 2. CHANGE PASSWORD (requires token verification)
    // In the "changePassword" section of adminAuth.js, around line 95-130
// Look for this block and UPDATE it:
if (action === "changePassword") {
  console.log("Change password requested");
  console.log("Body received:", JSON.parse(event.body || "{}"));
  
  // FIX: Check both password and currentPassword since form might send either
  const password = body.password || currentPassword;
  
  if (!token || !password || !newPassword) {
    return { 
      statusCode: 400, 
      body: JSON.stringify({ 
        error: "Token, current password, and new password required",
        received: { 
          token: !!token, 
          hasPassword: !!password,
          hasNewPassword: !!newPassword 
        }
      }) 
    };
  }

  // Verify session first
  const sessionRef = db.collection("admin_sessions").doc(token);
  const sessionDoc = await sessionRef.get();
  
  if (!sessionDoc.exists) {
    return { 
      statusCode: 401, 
      body: JSON.stringify({ error: "Invalid session" }) 
    };
  }

  const sessionData = sessionDoc.data();
  
  // Check if session expired
  if (sessionData.expiresAt < Date.now()) {
    await sessionRef.delete();
    return { 
      statusCode: 401, 
      body: JSON.stringify({ error: "Session expired" }) 
    };
  }

  // Get admin data
  const adminRef = db.collection("admin").doc("settings");
  const adminDoc = await adminRef.get();
  
  if (!adminDoc.exists) {
    return { 
      statusCode: 404, 
      body: JSON.stringify({ error: "Admin not found" }) 
    };
  }

  const adminData = adminDoc.data();
  
  // Verify current password (using simple base64)
  const currentBase64 = Buffer.from(password).toString('base64');
  console.log("Comparing:", currentBase64, "with:", adminData.passwordHash);
  
  if (currentBase64 !== adminData.passwordHash) {
    return { 
      statusCode: 401, 
      body: JSON.stringify({ error: "Current password is incorrect" }) 
    };
  }

  // Check new password length
  if (newPassword.length < 6) {
    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "New password must be at least 6 characters" }) 
    };
  }

  // Update password
  const newHash = Buffer.from(newPassword).toString('base64');
  
  await adminRef.update({
    passwordHash: newHash,
    salt: "simple",
    lastPasswordChange: admin.firestore.FieldValue.serverTimestamp(),
    lastUpdated: admin.firestore.FieldValue.serverTimestamp()
  });

  return {
    statusCode: 200,
    body: JSON.stringify({ 
      success: true,
      message: "Password changed successfully"
    })
  };
}

    // 3. INITIALIZE/RESET PASSWORD (no token required - for setup)
    if (action === "initialize") {
      if (!newPassword || newPassword.length < 6) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Password must be at least 6 characters" }) 
        };
      }

      const adminRef = db.collection("admin").doc("settings");
      const adminDoc = await adminRef.get();
      
      // Store as base64
      const hash = Buffer.from(newPassword).toString('base64');
      
      const updateData = {
        passwordHash: hash,
        salt: "simple",
        lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
        loginAttempts: 0,
        lockedUntil: null
      };
      
      // If document doesn't exist, add more fields
      if (!adminDoc.exists) {
        updateData.initializedAt = admin.firestore.FieldValue.serverTimestamp();
        updateData.lastLogin = null;
      } else {
        updateData.lastPasswordChange = admin.firestore.FieldValue.serverTimestamp();
      }
      
      await adminRef.set(updateData, { merge: true });

      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true,
          message: adminDoc.exists ? "Admin password reset successfully" : "Admin password set successfully"
        })
      };
    }

    // 4. VERIFY SESSION
    if (action === "verify") {
      if (!token) {
        return { 
          statusCode: 400, 
          body: JSON.stringify({ error: "Token required" }) 
        };
      }

      const sessionRef = db.collection("admin_sessions").doc(token);
      const sessionDoc = await sessionRef.get();
      
      if (!sessionDoc.exists) {
        return { 
          statusCode: 401, 
          body: JSON.stringify({ error: "Invalid session" }) 
        };
      }

      const sessionData = sessionDoc.data();
      
      // Check if session expired
      if (sessionData.expiresAt < Date.now()) {
        await sessionRef.delete();
        return { 
          statusCode: 401, 
          body: JSON.stringify({ error: "Session expired" }) 
        };
      }

      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true,
          valid: true
        })
      };
    }

    // 5. LOGOUT
    if (action === "logout") {
      if (token) {
        await db.collection("admin_sessions").doc(token).delete();
      }
      
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true })
      };
    }

    // 6. CHECK HEALTH
    if (action === "health") {
      return {
        statusCode: 200,
        body: JSON.stringify({ 
          success: true,
          message: "Admin auth system is running",
          timestamp: new Date().toISOString()
        })
      };
    }

    return { 
      statusCode: 400, 
      body: JSON.stringify({ error: "Unknown action" }) 
    };

  } catch (err) {
    console.error("❌ Admin auth error:", err);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ 
        error: "Server error",
        details: err.message 
      }) 
    };
  }
};