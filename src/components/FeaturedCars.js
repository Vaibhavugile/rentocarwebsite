
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";

import { db } from "../firebase";
import "./FeaturedCars.css";

// =====================================================
// FEATURED CARS SECTION
//
// Firestore collection: vehicles
// Business ID: tenant_001
//
// Filters:
// - businessId = tenant_001
// - isActive = true
// - status = available
//
// Uses actual Flutter VehicleService field names.
// =====================================================

const BUSINESS_ID = "tenant_001";

export default function FeaturedCars({ count = 4 }) {
  const navigate = useNavigate();
  const trackRef = useRef(null);

  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  // =====================================================
  // FETCH VEHICLES FROM FIRESTORE
  // =====================================================

  useEffect(() => {
    let isMounted = true;

    const fetchFeatured = async () => {
      setLoading(true);

      try {
        const vehiclesQuery = query(
          collection(db, "vehicles"),
          where("businessId", "==", BUSINESS_ID),
          where("isActive", "==", true),
          where("status", "==", "available"),
          orderBy("updatedAt", "desc"),
          limit(count)
        );

        const snapshot = await getDocs(vehiclesQuery);

        if (!isMounted) return;

        const vehicles = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();

          return {
            id: docSnap.id,

            ...data,

            // Map Flutter vehicle fields to website fields
            name: [data.make, data.model, data.variant]
              .filter(Boolean)
              .join(" ") || "Vehicle",

            type: data.vehicleType || "Car",
            fuel: data.fuelType || "Petrol",
            transmission: data.transmission || "Manual",

            pricePerDay: Number(data.dailyRate) || 0,

            image: data.imageUrl || "/logo.png",

            location: data.location || "Pune",

            year: data.year || "",

            registrationNumber: data.registrationNumber || "",

            rating: Number(data.rating) || 0,

            seats: Number(data.seats) || 5,

            features: Array.isArray(data.features)
              ? data.features
              : [],
          };
        });

        setCars(vehicles);
        setActiveIndex(0);

      } catch (error) {
        console.error("Error fetching tenant vehicles:", error);

        if (isMounted) {
          setCars([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchFeatured();

    return () => {
      isMounted = false;
    };
  }, [count]);

  // =====================================================
  // NAVIGATION
  // =====================================================

  const openCar = (carId) => {
    navigate(`/cars/${carId}`);
  };

  // =====================================================
  // CAROUSEL STEP
  // =====================================================

  const getCardStep = () => {
    const track = trackRef.current;

    if (!track || !track.firstChild) return 300;

    return (
      track.firstChild.getBoundingClientRect().width + 20
    );
  };

  // =====================================================
  // SCROLL LEFT / RIGHT
  // =====================================================

  const scrollTrack = (direction) => {
    const track = trackRef.current;

    if (!track) return;

    track.scrollBy({
      left: direction * getCardStep() * 2,
      behavior: "smooth",
    });
  };

  // =====================================================
  // GO TO SPECIFIC CARD
  // =====================================================

  const goToCard = (index) => {
    const track = trackRef.current;

    if (!track) return;

    track.scrollTo({
      left: index * getCardStep(),
      behavior: "smooth",
    });

    setActiveIndex(index);
  };

  // =====================================================
  // TRACK ACTIVE DOT WHILE SCROLLING / SWIPING
  // =====================================================

  useEffect(() => {
    const track = trackRef.current;

    if (!track || cars.length === 0) return;

    const handleScroll = () => {
      const step = getCardStep();

      if (!step) return;

      const index = Math.round(track.scrollLeft / step);

      const clamped = Math.max(
        0,
        Math.min(index, cars.length - 1)
      );

      setActiveIndex(clamped);
    };

    track.addEventListener("scroll", handleScroll, {
      passive: true,
    });

    return () => {
      track.removeEventListener("scroll", handleScroll);
    };
  }, [cars.length]);

  // =====================================================
  // LOADING SKELETON
  // =====================================================

  if (loading) {
    return (
      <section className="featured-cars">
        <div className="featured-cars-head">
          <div>
            <h2>Featured cars</h2>
            <p>Handpicked rides, ready when you are.</p>
          </div>
        </div>

        <div className="featured-cars-track">
          {Array.from({ length: count }).map((_, index) => (
            <div
              className="featured-card featured-card-skeleton"
              key={index}
            />
          ))}
        </div>
      </section>
    );
  }

  // =====================================================
  // NO VEHICLES
  // =====================================================

  if (cars.length === 0) {
    return null;
  }

  // =====================================================
  // RENDER FEATURED VEHICLES
  // =====================================================

  return (
    <section className="featured-cars">

      <div className="featured-cars-head">
        <div>
          <h2>Featured cars</h2>
          <p>Handpicked rides, ready when you are.</p>
        </div>
      </div>

      <div className="featured-cars-track" ref={trackRef}>

        {cars.map((car) => {

          const carName = car.name;
          const carType = car.type;
          const carLocation = car.location;
          const seats = car.seats;
          const fuel = car.fuel;
          const price = car.pricePerDay;
          const rating = car.rating;
          const image = car.image;

          const features = car.features;

          return (
            <article
              className="featured-card"
              key={car.id}
              role="link"
              tabIndex={0}
              onClick={() => openCar(car.id)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" ||
                  event.key === " "
                ) {
                  event.preventDefault();
                  openCar(car.id);
                }
              }}
            >

              {/* VEHICLE IMAGE */}

              <div className="featured-card-media">

                <img
                  src={image}
                  alt={`${carName} for rent in ${carLocation}`}
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.src = "/logo.png";
                  }}
                />

                <span className="featured-card-rating">
                  ★ {rating > 0 ? rating : "New"}
                </span>

                <span className="featured-card-price">
                  ₹{price.toLocaleString("en-IN")}
                  <small>/day</small>
                </span>

              </div>

              {/* VEHICLE DETAILS */}

              <div className="featured-card-body">

                <h3>{carName}</h3>

                <div className="featured-card-meta">
                  <span>{carType}</span>
                  <span>{seats} seats</span>
                  <span>{fuel}</span>
                </div>

                <div className="featured-card-location">
                  📍 {carLocation}
                </div>

                {features.length > 0 && (
                  <div className="featured-card-features">
                    {features.slice(0, 3).map((feature, index) => (
                      <span key={`${feature}-${index}`}>
                        {feature}
                      </span>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className="featured-card-cta"
                  onClick={(event) => {
                    event.stopPropagation();
                    openCar(car.id);
                  }}
                >
                  View details
                </button>

              </div>

            </article>
          );
        })}

      </div>

      {/* CAROUSEL CONTROLS */}

      <div className="featured-cars-controls">

        <button
          type="button"
          className="featured-cars-arrow featured-cars-arrow-left"
          aria-label="Scroll left"
          onClick={() => scrollTrack(-1)}
        >
          ‹
        </button>

        <div
          className="featured-cars-dots"
          role="tablist"
          aria-label="Featured cars"
        >
          {cars.map((car, index) => (
            <button
              key={`${car.id}-dot`}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              aria-label={`Show ${car.name} ${index + 1}`}
              className={`featured-cars-dot ${
                index === activeIndex
                  ? "featured-cars-dot-active"
                  : ""
              }`}
              onClick={() => goToCard(index)}
            />
          ))}
        </div>

        <button
          type="button"
          className="featured-cars-arrow featured-cars-arrow-right"
          aria-label="Scroll right"
          onClick={() => scrollTrack(1)}
        >
          ›
        </button>

      </div>

    </section>
  );
}
