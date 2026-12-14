
import React, { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import "./AuthModal.css";

export default function AuthModal({ isOpen, onClose }) {
  const { sendOtp, verifyOtp } = useAuth();

  const [step, setStep] = useState("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resendCountdown, setResendCountdown] = useState(0);

  // Reset modal whenever it opens.
  useEffect(() => {
    if (isOpen) {
      setStep("phone");
      setPhone("");
      setOtp("");
      setError("");
      setSuccess("");
      setLoading(false);
      setResendCountdown(0);
    }
  }, [isOpen]);

  // Resend OTP countdown.
  useEffect(() => {
    if (!isOpen || resendCountdown <= 0) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setResendCountdown((previous) => Math.max(0, previous - 1));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [isOpen, resendCountdown]);

  if (!isOpen) {
    return null;
  }

  // --------------------------------------------------
  // PHONE INPUT
  // --------------------------------------------------

  const handlePhoneChange = (e) => {
    const value = e.target.value.replace(/\D/g, "");

    if (value.length <= 10) {
      setPhone(value);
    }
  };

  // --------------------------------------------------
  // OTP INPUT
  // --------------------------------------------------

  const handleOtpChange = (e) => {
    const value = e.target.value.replace(/\D/g, "");

    if (value.length <= 6) {
      setOtp(value);
    }
  };

  // --------------------------------------------------
  // SEND WHATSAPP OTP
  // --------------------------------------------------

  const handleSendOTP = async (e) => {
    if (e) e.preventDefault();

    setError("");
    setSuccess("");

    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setLoading(true);

    try {
      const phoneNumber = `+91${phone}`;

      await sendOtp(phoneNumber);

      setOtp("");
      setStep("otp");
      setResendCountdown(60);

      setSuccess(`WhatsApp OTP sent to +91 ${phone}.`);
    } catch (err) {
      console.error("WhatsApp OTP sending error:", err);

      setError(
        err.message || "Unable to send WhatsApp OTP. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // VERIFY WHATSAPP OTP
  // --------------------------------------------------

  const handleVerifyOTP = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!/^\d{6}$/.test(otp)) {
      setError("Please enter the 6-digit OTP.");
      return;
    }

    setLoading(true);

    try {
      const phoneNumber = `+91${phone}`;

      await verifyOtp({
        phoneNumber,
        otp,
      });

      setSuccess("Welcome to RentoCar!");

      // Firebase authentication and customer creation have completed.
      // Closing the modal lets the existing booking page continue.
      onClose();
    } catch (err) {
      console.error("OTP verification error:", err);

      setError(
        err.message || "Unable to verify OTP. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------------------
  // RESEND OTP
  // --------------------------------------------------

  const handleResendOTP = async () => {
    if (loading || resendCountdown > 0) {
      return;
    }

    setOtp("");
    await handleSendOTP();
  };

  // --------------------------------------------------
  // CHANGE PHONE NUMBER
  // --------------------------------------------------

  const handleBack = () => {
    if (loading) return;

    setStep("phone");
    setOtp("");
    setError("");
    setSuccess("");
    setResendCountdown(0);
  };

  // --------------------------------------------------
  // CLOSE
  // --------------------------------------------------

  const handleClose = () => {
    if (loading) return;

    setError("");
    setSuccess("");
    setOtp("");
    setPhone("");
    setResendCountdown(0);

    onClose();
  };

  // --------------------------------------------------
  // JSX
  // --------------------------------------------------

  return (
    <div
      className="rd-auth-overlay"
      onMouseDown={handleClose}
    >
      <div
        className="rd-auth-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* CLOSE */}

        <button
          className="rd-auth-close"
          onClick={handleClose}
          type="button"
          aria-label="Close login"
          disabled={loading}
        >
          ×
        </button>

        {/* LEFT SIDE */}

        <div className="rd-auth-left">
          <div className="rd-auth-brand">
            <div className="rd-brand-icon">R</div>
            <span>RentoCar</span>
          </div>

          <div className="rd-auth-left-content">
            <span className="rd-auth-label">
              SELF-DRIVE RENTALS
            </span>

            <h2>
              Drive more.
              <br />
              <span>Worry less.</span>
            </h2>

            <p>
              Your next adventure is just a few clicks away.
              Choose your car, hit the road and enjoy the journey.
            </p>

            <div className="rd-auth-features">
              <div className="rd-feature">
                <span>✓</span>
                <p>Verified rental cars</p>
              </div>

              <div className="rd-feature">
                <span>✓</span>
                <p>Flexible self-drive bookings</p>
              </div>

              <div className="rd-feature">
                <span>✓</span>
                <p>Simple & secure payments</p>
              </div>
            </div>
          </div>

          <div className="rd-auth-circle circle-one"></div>
          <div className="rd-auth-circle circle-two"></div>

          <div className="rd-car-shape">
            🚗
          </div>
        </div>

        {/* RIGHT SIDE */}

        <div className="rd-auth-right">
          {step === "phone" ? (
            <>
              <div className="rd-auth-heading">
                <span>Welcome to Rentocar</span>

                <h2>Login or Sign Up</h2>

                <p>
                  Enter your mobile number to continue.
                </p>
              </div>

              <form onSubmit={handleSendOTP}>
                <label className="rd-input-label">
                  Mobile number
                </label>

                <div className="rd-phone-box">
                  <div className="rd-country">
                    <span>🇮🇳</span>
                    <strong>+91</strong>
                  </div>

                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="Enter mobile number"
                    value={phone}
                    onChange={handlePhoneChange}
                    maxLength={10}
                    autoComplete="tel"
                    disabled={loading}
                  />
                </div>

                {error && (
                  <div className="rd-auth-error">
                    {error}
                  </div>
                )}

                {success && (
                  <div className="rd-auth-success">
                    {success}
                  </div>
                )}

                <button
                  type="submit"
                  className="rd-auth-button"
                  disabled={loading || phone.length !== 10}
                >
                  {loading ? (
                    <>
                      <span className="rd-spinner"></span>
                      Sending WhatsApp OTP...
                    </>
                  ) : (
                    <>
                      Continue
                      <span>→</span>
                    </>
                  )}
                </button>
              </form>

              <div className="rd-secure">
                <span>🔒</span>

                <div>
                  <strong>Secure login</strong>

                  <p>
                    Your account is protected with secure
                    WhatsApp OTP verification.
                  </p>
                </div>
              </div>

              <p className="rd-terms">
                By continuing, you agree to our{" "}
                <a href="/privacy">Privacy Policy</a>{" "}
                and{" "}
                <a href="/terms">Terms of Use</a>.
              </p>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rd-back"
                onClick={handleBack}
                disabled={loading}
              >
                ← Change mobile number
              </button>

              <div className="rd-auth-heading">
                <span>Almost there</span>

                <h2>Verify your number</h2>

                <p>
                  Enter the WhatsApp OTP sent to
                  <br />
                  <strong>+91 {phone}</strong>
                </p>
              </div>

              <form onSubmit={handleVerifyOTP}>
                <label className="rd-input-label">
                  One-time password
                </label>

                <input
                  className="rd-otp"
                  type="text"
                  inputMode="numeric"
                  placeholder="• • • • • •"
                  value={otp}
                  onChange={handleOtpChange}
                  maxLength={6}
                  autoComplete="one-time-code"
                  autoFocus
                  disabled={loading}
                />

                {error && (
                  <div className="rd-auth-error">
                    {error}
                  </div>
                )}

                {success && (
                  <div className="rd-auth-success">
                    {success}
                  </div>
                )}

                <button
                  type="submit"
                  className="rd-auth-button"
                  disabled={loading || otp.length !== 6}
                >
                  {loading ? (
                    <>
                      <span className="rd-spinner"></span>
                      Verifying...
                    </>
                  ) : (
                    <>
                      Verify & Continue
                      <span>→</span>
                    </>
                  )}
                </button>
              </form>

              <button
                type="button"
                className="rd-resend"
                onClick={handleResendOTP}
                disabled={loading || resendCountdown > 0}
              >
                {resendCountdown > 0 ? (
                  <>
                    Resend OTP in{" "}
                    <span>{resendCountdown}s</span>
                  </>
                ) : (
                  <>
                    Didn't receive the OTP?{" "}
                    <span>Resend OTP</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
