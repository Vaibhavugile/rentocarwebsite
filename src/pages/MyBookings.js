import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import SEO from "../components/SEO";
import "./MyBookings.css";

const TABS = ["Upcoming", "Active", "Completed", "Cancelled"];

const toDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === "function") return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const startOfDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const sameDay = (a, b) =>
  !!a && !!b &&
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const getStatus = (booking) =>
  String(booking.status || booking.bookingStatus || "pending")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .trim()
    .toLowerCase();

const isCancelled = (booking) =>
  ["cancelled", "canceled", "rejected", "noshow", "no show"].includes(
    getStatus(booking).replace(/\s/g, "")
  );

const isCompleted = (booking) =>
  ["completed", "finished", "returned"].includes(getStatus(booking));

const isOngoing = (booking) => {
  const status = getStatus(booking);
  if (["active", "return pending", "return"].includes(status)) return true;
  const pickup = toDate(booking.pickupDateTime || booking.pickup);
  const drop = toDate(booking.returnDateTime || booking.drop);
  const now = new Date();
  return !isCancelled(booking) && !isCompleted(booking) &&
    !!pickup && !!drop && pickup <= now && drop > now;
};

const getPickup = (booking) =>
  toDate(booking.pickupDateTime || booking.pickup || booking.startDate);
const getReturn = (booking) =>
  toDate(booking.returnDateTime || booking.drop || booking.endDate);

const formatDateTime = (value) => {
  const date = toDate(value);
  return date
    ? date.toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : "Not available";
};

const getCarName = (booking) =>
  booking.carName || booking.car?.name || booking.vehicleName || "Rental car";

const getCarImage = (booking) =>
  booking.carImage || booking.car?.image ||
  (Array.isArray(booking.car?.images) ? booking.car.images[0] : "") || "";

const getTotal = (booking) =>
  booking.totalAmount ?? booking.totalPrice ?? booking.amountPayable ??
  booking.pricing?.amountPayable ?? booking.pricing?.total ?? 0;

const getBookingId = (booking) =>
  booking.bookingNumber || booking.bookingId || booking.id;

const getTabForBooking = (booking) => {
  if (isCancelled(booking)) return "Cancelled";
  if (isCompleted(booking)) return "Completed";
  if (isOngoing(booking)) return "Active";
  return "Upcoming";
};

export default function MyBookings() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("Upcoming");
  const [focusedMonth, setFocusedMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);

  const fetchBookings = useCallback(async () => {
    if (!currentUser?.uid) {
      setBookings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      // RentoCar's tenant-based Flutter app stores customer bookings at:
      // tenants/{tenantId}/bookings/{bookingId}, with customerId as the owner field.
      // Keep the top-level queries as a compatibility fallback for older web records.
      const tenantId = currentUser.tenantId || currentUser.tenant || "tenant_001";
      const tenantBookingsRef = collection(db, "tenants", tenantId, "bookings");
      const rootBookingsRef = collection(db, "bookings");

      const bookingQueries = [
        query(tenantBookingsRef, where("customerId", "==", currentUser.uid)),
        query(tenantBookingsRef, where("userId", "==", currentUser.uid)),
        query(rootBookingsRef, where("userId", "==", currentUser.uid)),
        query(rootBookingsRef, where("customerId", "==", currentUser.uid)),
      ];

      // A denied legacy query should not prevent valid tenant bookings from loading.
      const results = await Promise.allSettled(bookingQueries.map((bookingQuery) => getDocs(bookingQuery)));
      const merged = new Map();
      const queryErrors = [];

      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          result.value.docs.forEach((bookingDoc) => {
            const key = `${bookingDoc.ref.path}/${bookingDoc.id}`;
            merged.set(key, { id: bookingDoc.id, ...bookingDoc.data() });
          });
        } else {
          queryErrors.push({ queryIndex: index, error: result.reason });
        }
      });

      const list = Array.from(merged.values());
      list.sort((a, b) => {
        const aTime = toDate(a.createdAt)?.getTime() || 0;
        const bTime = toDate(b.createdAt)?.getTime() || 0;
        return bTime - aTime;
      });

      console.info("RentoCar bookings fetch:", {
        uid: currentUser.uid,
        tenantId,
        bookingCount: list.length,
        queryCounts: results.map((result) => result.status === "fulfilled" ? result.value.size : "denied/error"),
      });
      if (queryErrors.length) console.warn("Some booking queries could not be read:", queryErrors);

      if (list.length === 0 && queryErrors.length === bookingQueries.length) {
        throw queryErrors[0].error || new Error("All booking queries were denied.");
      }
      setBookings(list);
    } catch (err) {
      console.error("Failed to load bookings:", err);
      setError(err?.message || "Unable to load your bookings. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const cancelledBookings = useMemo(
    () => bookings.filter(isCancelled).sort(
      (a, b) => (getPickup(b)?.getTime() || 0) - (getPickup(a)?.getTime() || 0)
    ),
    [bookings]
  );

  const filteredBookings = useMemo(() => {
    if (activeTab === "Cancelled") return cancelledBookings;
    let result = bookings.filter((booking) => getTabForBooking(booking) === activeTab);
    if (selectedDate) {
      result = result.filter((booking) => {
        const pickup = getPickup(booking);
        const drop = getReturn(booking);
        if (!pickup || !drop) return sameDay(pickup, selectedDate);
        const dayStart = startOfDay(selectedDate);
        const dayEnd = new Date(dayStart.getTime() + 86400000);
        return pickup < dayEnd && drop > dayStart;
      });
    }
    return result.sort(
      (a, b) => (getPickup(a)?.getTime() || 0) - (getPickup(b)?.getTime() || 0)
    );
  }, [bookings, activeTab, selectedDate, cancelledBookings]);

  const calendarCells = useMemo(() => {
    const first = new Date(focusedMonth.getFullYear(), focusedMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(focusedMonth.getFullYear(), focusedMonth.getMonth() + 1, 0).getDate();
    const cells = Array(offset).fill(null);
    for (let day = 1; day <= days; day += 1) {
      cells.push(new Date(focusedMonth.getFullYear(), focusedMonth.getMonth(), day));
    }
    while (cells.length % 7) cells.push(null);
    return cells;
  }, [focusedMonth]);

  const hasBookingOn = (date) =>
    bookings.some((booking) => {
      if (isCancelled(booking)) return false;
      const pickup = getPickup(booking);
      const drop = getReturn(booking);
      if (!pickup || !drop) return sameDay(pickup, date);
      const dayStart = startOfDay(date);
      const dayEnd = new Date(dayStart.getTime() + 86400000);
      return pickup < dayEnd && drop > dayStart;
    });

  const changeMonth = (delta) => {
    setFocusedMonth((month) => new Date(month.getFullYear(), month.getMonth() + delta, 1));
    setSelectedDate(null);
  };

  const selectCalendarDate = (date) => {
    setSelectedDate((current) => sameDay(current, date) ? null : date);
    setActiveTab("Upcoming");
  };

  const statusClass = (booking) => {
    const status = getStatus(booking).replace(/\s/g, "-");
    if (["confirmed", "pickup-pending"].includes(status)) return "confirmed";
    if (["active", "return-pending"].includes(status)) return "active";
    if (["completed", "finished", "returned"].includes(status)) return "completed";
    if (["cancelled", "canceled", "rejected", "no-show", "noshow"].includes(status)) return "cancelled";
    return "pending";
  };

  const statusLabel = (booking) => {
    const status = getStatus(booking);
    return status.replace(/\b\w/g, (letter) => letter.toUpperCase());
  };

  const openBooking = (booking) => setSelectedBooking(booking);

  if (!currentUser) {
    return (
      <div className="bookings-page">
        <SEO title="My Bookings | RentoCar" description="View your RentoCar trips." canonical="/my-bookings" noIndex />
        <div className="bookings-heading">
          <span className="bookings-eyebrow">YOUR TRIPS</span>
          <h1>My Bookings</h1>
          <p>All your journeys, in one place.</p>
        </div>
        <div className="bookings-empty">
          <div className="bookings-empty-icon">🚗</div>
          <h2>Log in to see your bookings</h2>
          <p>Once you sign in, all your trips will show up here.</p>
          <button className="bookings-primary-btn" onClick={() => navigate("/login", { state: { redirectTo: "/my-bookings" } })}>
            Log in to continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bookings-page">
      <SEO
        title="My Bookings | RentoCar"
        description="View and manage your RentoCar self-drive car rental bookings and upcoming trips."
        canonical="/my-bookings"
        image="/logo.png"
        noIndex
      />

      <header className="bookings-heading">
        <div>
          <span className="bookings-eyebrow">YOUR TRIPS</span>
          <h1>My Bookings</h1>
          <p>Plan ahead, track your ride and revisit past journeys.</p>
        </div>
        <button className="bookings-refresh" type="button" onClick={fetchBookings} disabled={loading} aria-label="Refresh bookings">
          <span className={loading ? "refresh-icon spinning" : "refresh-icon"}>↻</span>
          <span>Refresh</span>
        </button>
      </header>

      {loading ? (
        <div className="bookings-loading"><span className="booking-spinner" />Loading your trips...</div>
      ) : error ? (
        <div className="bookings-empty bookings-error">
          <div className="bookings-empty-icon">!</div>
          <h2>Unable to load bookings</h2>
          <p>{error}</p>
          <button className="bookings-primary-btn" onClick={fetchBookings}>Try again</button>
        </div>
      ) : (
        <>
          <section className="booking-calendar-card">
            <div className="calendar-header">
              <div>
                <span className="calendar-kicker">PLAN YOUR JOURNEY</span>
                <h2>Booking calendar</h2>
                <p>Choose a date to see your scheduled trips.</p>
              </div>
              <div className="calendar-month-controls">
                <button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month">‹</button>
                <strong>{focusedMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong>
                <button type="button" onClick={() => changeMonth(1)} aria-label="Next month">›</button>
              </div>
            </div>

            <div className="calendar-grid calendar-weekdays">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="calendar-grid calendar-days">
              {calendarCells.map((date, index) => date ? (
                <button
                  type="button"
                  key={date.toISOString()}
                  className={[
                    "calendar-day",
                    sameDay(date, selectedDate) ? "selected" : "",
                    sameDay(date, new Date()) ? "today" : "",
                    hasBookingOn(date) ? "has-booking" : "",
                  ].filter(Boolean).join(" ")}
                  onClick={() => selectCalendarDate(date)}
                  aria-label={`${date.toDateString()}${hasBookingOn(date) ? ", booking scheduled" : ""}`}
                >
                  <span>{date.getDate()}</span>
                  <i />
                </button>
              ) : <span className="calendar-day-placeholder" key={`empty-${index}`} />)}
            </div>
            <div className="calendar-footer">
              <span><i className="legend-dot booking-dot" /> Scheduled booking</span>
              <span><i className="legend-dot selected-dot" /> Selected date</span>
              <button type="button" onClick={() => setSelectedDate(null)} disabled={!selectedDate}>Clear date</button>
            </div>
          </section>

          <section className="bookings-results">
            <div className="booking-tabs" role="tablist" aria-label="Booking status">
              {TABS.map((tab) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  className={activeTab === tab ? "active" : ""}
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab);
                    if (tab === "Cancelled") setSelectedDate(null);
                  }}
                >
                  {tab}
                  <span>{tab === "Cancelled" ? cancelledBookings.length : bookings.filter((b) => getTabForBooking(b) === tab).length}</span>
                </button>
              ))}
            </div>

            <div className="bookings-list-heading">
              <div>
                <h2>{activeTab} trips</h2>
                <p>{selectedDate ? `Bookings touching ${selectedDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : "Your booking history and trip updates"}</p>
              </div>
              <span className="booking-count">{filteredBookings.length} {filteredBookings.length === 1 ? "booking" : "bookings"}</span>
            </div>

            {filteredBookings.length === 0 ? (
              <div className="bookings-empty compact-empty">
                <div className="bookings-empty-icon">{activeTab === "Cancelled" ? "↗" : "🗓"}</div>
                <h2>{activeTab === "Cancelled" ? "No cancelled bookings" : selectedDate ? "No booking on this date" : `No ${activeTab.toLowerCase()} bookings`}</h2>
                <p>{selectedDate ? "Choose another date or clear the selected date to see your trips." : "Your bookings will appear here once you make a reservation."}</p>
                {selectedDate && <button className="bookings-text-btn" onClick={() => setSelectedDate(null)}>Clear selected date</button>}
                {activeTab === "Upcoming" && <button className="bookings-primary-btn" onClick={() => navigate("/cars")}>Browse cars</button>}
              </div>
            ) : (
              <div className="bookings-list">
                {filteredBookings.map((booking) => (
                  <article className="booking-card" key={booking.id} onClick={() => openBooking(booking)}>
                    <div className="booking-card-main">
                      <div className="booking-car-image">
                        {getCarImage(booking) ? <img src={getCarImage(booking)} alt={getCarName(booking)} onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <span>🚘</span>}
                      </div>
                      <div className="booking-card-info">
                        <div className="booking-card-title-row">
                          <h3>{getCarName(booking)}</h3>
                          <span className={`booking-status ${statusClass(booking)}`}>{statusLabel(booking)}</span>
                        </div>
                        <p className="booking-reference">Booking ID: {getBookingId(booking) || booking.id}</p>
                        <div className="booking-date-line"><span>↗</span>{formatDateTime(getPickup(booking))}</div>
                        <div className="booking-date-line"><span>↘</span>{formatDateTime(getReturn(booking))}</div>
                      </div>
                    </div>
                    <div className="booking-card-footer">
                      <span className="booking-location">⌖ {booking.pickupBranchName || booking.pickupBranch?.name || booking.pickupLocation || "Pickup location"}</span>
                      <strong>₹{money(getTotal(booking))}</strong>
                      <span className="booking-view-link">View details →</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {selectedBooking && (
        <div className="booking-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedBooking(null);
        }}>
          <section className="booking-detail-modal" role="dialog" aria-modal="true" aria-labelledby="booking-detail-title">
            <div className="booking-modal-header">
              <div>
                <span className="bookings-eyebrow">BOOKING OVERVIEW</span>
                <h2 id="booking-detail-title">Booking details</h2>
                <p>{getBookingId(selectedBooking) || selectedBooking.id}</p>
              </div>
              <button type="button" onClick={() => setSelectedBooking(null)} aria-label="Close details">×</button>
            </div>
            <div className="booking-detail-content">
              <div className="detail-hero">
                <div className="detail-car-image">
                  {getCarImage(selectedBooking) ? <img src={getCarImage(selectedBooking)} alt={getCarName(selectedBooking)} /> : <span>🚘</span>}
                </div>
                <div>
                  <span className={`booking-status ${statusClass(selectedBooking)}`}>{statusLabel(selectedBooking)}</span>
                  <h3>{getCarName(selectedBooking)}</h3>
                  <p>{[selectedBooking.car?.type, selectedBooking.car?.transmission, selectedBooking.car?.fuel].filter(Boolean).join(" · ") || "RentoCar vehicle"}</p>
                </div>
              </div>

              <div className="detail-section">
                <h3>Rental schedule</h3>
                <div className="detail-grid">
                  <Detail label="Pickup" value={formatDateTime(getPickup(selectedBooking))} />
                  <Detail label="Return" value={formatDateTime(getReturn(selectedBooking))} />
                  <Detail label="Rental type" value={selectedBooking.rentalType || "—"} />
                  <Detail label="Duration" value={selectedBooking.days ? `${selectedBooking.days} day(s)` : selectedBooking.durationLabel || "—"} />
                  <Detail label="Pickup branch" value={selectedBooking.pickupBranchName || selectedBooking.pickupBranch?.name || selectedBooking.pickupLocation || "—"} />
                  <Detail label="Return branch" value={selectedBooking.returnBranchName || selectedBooking.returnBranch?.name || selectedBooking.returnLocation || "—"} />
                </div>
              </div>

              <div className="detail-section">
                <h3>Customer</h3>
                <div className="detail-grid">
                  <Detail label="Name" value={selectedBooking.customerName || "—"} />
                  <Detail label="Phone" value={selectedBooking.customerPhone || "—"} />
                  <Detail label="Email" value={selectedBooking.customerEmail || "—"} />
                </div>
              </div>

              <div className="detail-section">
                <h3>Pricing breakdown</h3>
                <PriceRow label="Base rental" value={selectedBooking.baseAmount ?? selectedBooking.pricing?.rentalPrice} />
                <PriceRow label="Extra KM" value={selectedBooking.extraKmAmount ?? selectedBooking.pricing?.extraKmCharge} />
                <PriceRow label="Extra time" value={selectedBooking.extraTimeAmount ?? selectedBooking.pricing?.extraTimeCharge} />
                <PriceRow label="Add-ons" value={selectedBooking.addOnsAmount ?? selectedBooking.pricing?.addOnTotal} />
                <PriceRow label="Protection" value={selectedBooking.protectionAmount ?? selectedBooking.pricing?.protectionTotal} />
                <PriceRow label="Tax" value={selectedBooking.taxAmount ?? selectedBooking.pricing?.taxAmount} />
                <PriceRow label="Discount" value={-(selectedBooking.discountAmount ?? selectedBooking.pricing?.discountAmount ?? 0)} />
                <PriceRow label="Security deposit" value={selectedBooking.securityDeposit} />
                <PriceRow label="Total booking value" value={getTotal(selectedBooking)} strong />
              </div>

              <div className="detail-section">
                <h3>Payment summary</h3>
                <div className="detail-grid">
                  <Detail label="Payment status" value={selectedBooking.paymentStatus || "Not recorded"} />
                  <Detail label="Payment method" value={selectedBooking.paymentMethod || "Not recorded"} />
                  <Detail label="Paid" value={`₹${money(selectedBooking.paidAmount || 0)}`} />
                  <Detail label="Balance due" value={`₹${money(selectedBooking.balanceAmount ?? Math.max(0, getTotal(selectedBooking) - (selectedBooking.paidAmount || 0)))}`} />
                </div>
              </div>
            </div>
            <div className="booking-modal-actions">
              <button type="button" className="bookings-secondary-btn" onClick={() => setSelectedBooking(null)}>Close</button>
              <button type="button" className="bookings-primary-btn" onClick={() => {
                const carId = selectedBooking.carId || selectedBooking.car?.id;
                setSelectedBooking(null);
                if (carId) navigate(`/cars/${carId}`);
              }}>View car</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value }) {
  return <div className="booking-detail-field"><span>{label}</span><strong>{value || "—"}</strong></div>;
}

function PriceRow({ label, value, strong = false }) {
  const amount = Number(value || 0);
  return (
    <div className={`booking-detail-price-row ${strong ? "strong" : ""}`}>
      <span>{label}</span><strong>{amount < 0 ? `-₹${money(Math.abs(amount))}` : `₹${money(amount)}`}</strong>
    </div>
  );
}
