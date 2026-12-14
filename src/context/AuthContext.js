
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import {
  getFunctions,
  httpsCallable,
} from "firebase/functions";

import { auth, db } from "../firebase";

const AuthContext = createContext(null);

const TENANT_ID = "tenant_001";
const FUNCTIONS_REGION = "asia-south1";
const CALLABLE_TIMEOUT = 30000;

const functions = getFunctions(auth.app, FUNCTIONS_REGION);

// --------------------------------------------------
// FIREBASE FUNCTIONS ERROR MESSAGES
// --------------------------------------------------

const getFunctionErrorMessage = (error, operation) => {
  const messages = {
    "functions/invalid-argument":
      "Please check your mobile number and OTP.",

    "functions/unauthenticated":
      "Authentication failed. Please try again.",

    "functions/permission-denied":
      "You are not allowed to perform this action.",

    "functions/not-found":
      operation === "send"
        ? "OTP service is unavailable."
        : "OTP session not found. Please request a new OTP.",

    "functions/failed-precondition":
      "OTP service configuration error. Please contact support.",

    "functions/resource-exhausted":
      operation === "send"
        ? "Too many OTP requests. Please try again later."
        : "Too many incorrect attempts. Please try again later.",

    "functions/unavailable":
      "Service is temporarily unavailable. Please try again.",

    "functions/deadline-exceeded":
      "Request timed out. Please try again.",

    "functions/internal":
      "The OTP server encountered an error. Please try again.",

    "functions/cancelled":
      "Request was cancelled. Please try again.",
  };

  if (error?.code && messages[error.code]) {
    return messages[error.code];
  }

  return error?.message || "Something went wrong. Please try again.";
};

// --------------------------------------------------
// PHONE VALIDATION
// --------------------------------------------------

const isValidIndianPhone = (phone) => {
  return /^\+91[6-9]\d{9}$/.test(phone);
};

// --------------------------------------------------
// AUTH PROVIDER
// --------------------------------------------------

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // --------------------------------------------------
  // AUTH STATE LISTENER
  // --------------------------------------------------

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        setCurrentUser(user);
        setLoading(false);
      },
      (error) => {
        console.error("Firebase auth state error:", error);

        setCurrentUser(null);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, []);

  // --------------------------------------------------
  // SEND MSG91 WHATSAPP OTP
  // --------------------------------------------------

  const sendOtp = async (phoneNumber) => {
    const phone = String(phoneNumber || "").trim();

    if (!isValidIndianPhone(phone)) {
      throw new Error(
        "Please enter a valid Indian mobile number."
      );
    }

    try {
      const sendMsg91Otp = httpsCallable(
        functions,
        "sendMsg91Otp",
        { timeout: CALLABLE_TIMEOUT }
      );

      const result = await sendMsg91Otp({
        tenantId: TENANT_ID,
        phoneNumber: phone,
      });

      const data = result.data || {};

      if (data.success !== true) {
        throw new Error(
          data.message || "Unable to send WhatsApp OTP."
        );
      }

      return data;

    } catch (error) {
      console.error("Send WhatsApp OTP error:", error);

      if (error instanceof Error && !error.code) {
        throw error;
      }

      throw new Error(
        getFunctionErrorMessage(error, "send")
      );
    }
  };

  // --------------------------------------------------
  // CREATE CUSTOMER IF NOT EXISTS
  // CUSTOMER DOCUMENT ID = FIREBASE AUTH UID
  // --------------------------------------------------

  const createCustomerIfNotExists = async (user) => {
    if (!user || !user.uid) {
      throw new Error("User is not authenticated.");
    }

    const customerRef = doc(
      db,
      "tenants",
      TENANT_ID,
      "customers",
      user.uid
    );

    try {
      // Check existing customer first.
      const existing = await getDoc(customerRef);

      if (existing.exists()) {
        const existingData = existing.data();

        if (existingData.tenantId !== TENANT_ID) {
          throw new Error("Customer tenant mismatch.");
        }

        // Never overwrite existing customer information.
        return existingData;
      }

      const now = serverTimestamp();

      const customerData = {
        customerId: user.uid,
        firebaseUid: user.uid,
        tenantId: TENANT_ID,

        fullName: "",
        phone: user.phoneNumber || "",
        email: user.email || "",

        profileImageUrl: "",
        dateOfBirth: "",
        gender: "",

        address: null,
        emergencyContact: null,

        kycStatus: "not_started",
        profileCompleted: false,
        isActive: true,

        totalBookings: 0,
        completedBookings: 0,

        createdAt: now,
        updatedAt: now,
      };

      // Create only if the document does not already exist.
      await setDoc(
        customerRef,
        customerData,
        { merge: false }
      );

      const saved = await getDoc(customerRef);

      if (!saved.exists()) {
        throw new Error(
          "Unable to create customer profile."
        );
      }

      const savedData = saved.data();

      if (savedData.tenantId !== TENANT_ID) {
        throw new Error("Customer tenant mismatch.");
      }

      return savedData;

    } catch (error) {
      console.error(
        "Create customer profile error:",
        error
      );

      throw error;
    }
  };

  // --------------------------------------------------
  // VERIFY MSG91 OTP
  // FIREBASE CUSTOM TOKEN LOGIN
  // --------------------------------------------------

  const verifyOtp = async ({ phoneNumber, otp }) => {
    const phone = String(phoneNumber || "").trim();
    const code = String(otp || "").trim();

    if (!isValidIndianPhone(phone)) {
      throw new Error(
        "Please enter a valid Indian mobile number."
      );
    }

    if (!/^\d{6}$/.test(code)) {
      throw new Error(
        "Please enter the 6-digit OTP."
      );
    }

    try {
      const verifyMsg91Otp = httpsCallable(
        functions,
        "verifyMsg91Otp",
        { timeout: CALLABLE_TIMEOUT }
      );

      const result = await verifyMsg91Otp({
        tenantId: TENANT_ID,
        phoneNumber: phone,
        otp: code,
      });

      const data = result.data || {};

      if (data.success !== true || !data.customToken) {
        throw new Error(
          data.message || "Invalid or expired OTP."
        );
      }

      // Authenticate Firebase user using custom token.
      const credential = await signInWithCustomToken(
        auth,
        data.customToken
      );

      const user = credential.user;

      if (!user) {
        throw new Error(
          "Firebase authentication failed."
        );
      }

      // Create customer document only if it does not exist.
      await createCustomerIfNotExists(user);

      return user;

    } catch (error) {
      console.error(
        "WhatsApp OTP verification error:",
        error
      );

      if (error instanceof Error && !error.code) {
        throw error;
      }

      throw new Error(
        getFunctionErrorMessage(error, "verify")
      );
    }
  };

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout error:", error);
      throw error;
    }
  };

  // --------------------------------------------------
  // CONTEXT VALUE
  // --------------------------------------------------

  const value = {
    currentUser,
    loading,
    isLoggedIn: !!currentUser,

    sendOtp,
    verifyOtp,
    createCustomerIfNotExists,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// --------------------------------------------------
// CUSTOM AUTH HOOK
// --------------------------------------------------

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider."
    );
  }

  return context;
}
