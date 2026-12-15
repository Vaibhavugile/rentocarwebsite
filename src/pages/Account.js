import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SEO from "../components/SEO";
import "./Account.css";

const formatDate = (value) => {
  if (!value) return "Not available";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

const getProviderName = (user) => {
  const providers = user?.providerData?.map((item) => item.providerId) || [];
  if (providers.includes("phone")) return "Phone";
  if (providers.includes("google.com")) return "Google";
  if (providers.includes("password")) return "Email and password";
  return providers.length ? providers.join(", ") : "Firebase account";
};

function Detail({ label, value, muted = false }) {
  return (
    <div className="account-detail">
      <span className="account-detail-label">{label}</span>
      <strong className={muted ? "is-muted" : ""}>{value || "Not available"}</strong>
    </div>
  );
}

export default function Account() {
  const auth = useAuth();
  const currentUser = auth?.currentUser || null;
  const isLoading = Boolean(auth?.loading);

  const details = useMemo(() => {
    const name =
      currentUser?.displayName?.trim() ||
      currentUser?.phoneNumber ||
      currentUser?.email?.split("@")[0] ||
      "RentoCar User";

    return {
      name,
      phone: currentUser?.phoneNumber || "Not added",
      email: currentUser?.email || "Not added",
      photo: currentUser?.photoURL || "",
      initial: name.charAt(0).toUpperCase(),
      provider: getProviderName(currentUser),
      created: formatDate(currentUser?.metadata?.creationTime),
      lastLogin: formatDate(currentUser?.metadata?.lastSignInTime),
      emailVerified: Boolean(currentUser?.emailVerified),
      phoneVerified: Boolean(currentUser?.phoneNumber),
    };
  }, [currentUser]);

  if (isLoading) {
    return (
      <main className="account-page">
        <div className="account-loading">
          <span className="account-spinner" />
          <p>Loading your account...</p>
        </div>
      </main>
    );
  }

  if (!currentUser) {
    return (
      <>
        <SEO
          title="My Account | RentoCar"
          description="Sign in to manage your RentoCar account and bookings."
          canonical="/account"
          noIndex
        />
        <main className="account-page">
          <section className="account-guest-card">
            <div className="account-guest-icon">👤</div>
            <p className="account-eyebrow">RENTOCAR ACCOUNT</p>
            <h1>Sign in to view your account</h1>
            <p>Your profile details and booking information will appear here after you sign in.</p>
            <Link to="/login" className="account-primary-button">Sign in</Link>
            <Link to="/" className="account-text-link">Back to home</Link>
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <SEO
        title="My Account | RentoCar"
        description="View your RentoCar profile, contact details and account information."
        canonical="/account"
        noIndex
      />

      <main className="account-page">
        <div className="account-shell">
          <header className="account-mobile-heading">
            <div>
              <p className="account-eyebrow">YOUR PROFILE</p>
              <h1>My Account</h1>
            </div>
            <Link to="/my-bookings" className="account-mobile-bookings">My bookings</Link>
          </header>

          <aside className="account-sidebar">
            <div className="account-profile">
              <div className="account-avatar-wrap">
                {details.photo ? (
                  <img src={details.photo} alt={`${details.name} profile`} className="account-avatar-image" />
                ) : (
                  <div className="account-avatar">{details.initial}</div>
                )}
                <span className="account-avatar-online" aria-label="Signed in" />
              </div>
              <p className="account-profile-label">WELCOME BACK</p>
              <h2>{details.name}</h2>
              <p className="account-profile-contact">{details.phone}</p>
              <span className="account-member-pill"><span /> RentoCar member</span>
            </div>

            <div className="account-sidebar-stats">
              <div className="account-stat">
                <span className="account-stat-icon">✦</span>
                <span>Z-Points</span>
                <strong>—</strong>
              </div>
              <div className="account-stat">
                <span className="account-stat-icon">◈</span>
                <span>Credits</span>
                <strong>—</strong>
              </div>
            </div>

            <nav className="account-sidebar-nav" aria-label="Account navigation">
              <Link to="/my-bookings"><span className="account-nav-icon">▤</span>My Bookings<span className="account-nav-arrow">›</span></Link>
              <Link to="/account" className="active" aria-current="page"><span className="account-nav-icon">◎</span>Account<span className="account-nav-arrow">›</span></Link>
            </nav>

            <div className="account-sidebar-help">
              <span className="account-help-icon">?</span>
              <div>
                <strong>Need help?</strong>
                <p>We're here to help with your account.</p>
                <Link to="/contact">Contact support <span>↗</span></Link>
              </div>
            </div>
          </aside>

          <section className="account-content">
            <div className="account-content-top">
              <div>
                <p className="account-eyebrow">PROFILE OVERVIEW</p>
                <h1>Account details</h1>
                <p className="account-subtitle">Your personal information and sign-in details.</p>
              </div>
              <span className="account-secure-label"><span>✓</span> Secure account</span>
            </div>

            <section className="account-panel">
              <div className="account-panel-heading">
                <div className="account-panel-icon">▣</div>
                <div>
                  <h2>Contact information</h2>
                  <p>Contact details associated with your RentoCar account.</p>
                </div>
              </div>
              <div className="account-details-grid">
                <Detail label="Mobile number" value={details.phone} />
                <Detail label="Email address" value={details.email} />
              </div>
            </section>

            <section className="account-panel">
              <div className="account-panel-heading">
                <div className="account-panel-icon">♙</div>
                <div>
                  <h2>Personal details</h2>
                  <p>Your profile information from your signed-in account.</p>
                </div>
              </div>
              <div className="account-details-grid">
                <Detail label="Full name" value={details.name} />
                <Detail label="Sign-in method" value={details.provider} />
                <Detail label="Account created" value={details.created} />
                <Detail label="Last sign-in" value={details.lastLogin} />
              </div>
            </section>

            <section className="account-panel account-verification-panel">
              <div className="account-panel-heading">
                <div className="account-panel-icon">✓</div>
                <div>
                  <h2>Verification status</h2>
                  <p>Based on the information available from Firebase Authentication.</p>
                </div>
              </div>
              <div className="account-verification-list">
                <div className="account-verification-row">
                  <div><span className="account-verification-symbol">☎</span><span><strong>Mobile number</strong><small>{details.phoneVerified ? details.phone : "No mobile number is linked to this account."}</small></span></div>
                  <span className={`account-status-pill ${details.phoneVerified ? "verified" : "pending"}`}>{details.phoneVerified ? "Linked" : "Not linked"}</span>
                </div>
                <div className="account-verification-row">
                  <div><span className="account-verification-symbol">@</span><span><strong>Email address</strong><small>{details.email}</small></span></div>
                  <span className={`account-status-pill ${details.emailVerified ? "verified" : "pending"}`}>{details.emailVerified ? "Verified" : currentUser.email ? "Unverified" : "Not added"}</span>
                </div>
              </div>
            </section>

            <div className="account-security-note">
              <span className="account-security-check">✓</span>
              <div>
                <strong>Your account information is protected</strong>
                <p>These details are read from your signed-in account. To change your profile information, please contact RentoCar support.</p>
              </div>
            </div>

            <div className="account-footer-actions">
              <Link to="/my-bookings" className="account-secondary-button">View my bookings <span>→</span></Link>
              <Link to="/" className="account-back-link">← Back to home</Link>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
