const router = require("express").Router();
const validate = require("../middleware/validate");
const { requireAuth } = require("../middleware/auth");
const schemas = require("../schema");
const bookings = require("../controllers/bookings");
const payments = require("../controllers/payments");
const rateLimit = require("express-rate-limit");

// Booking spam / dates block karne wale abuse se bachav
const bookLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many booking attempts. Please try again in a few minutes." },
});

router.get("/listings/:listingId/availability", bookings.availability);
router.post("/listings/:listingId/bookings", requireAuth, bookLimiter, validate(schemas.booking), bookings.create);
router.get("/bookings/mine", requireAuth, bookings.mine);
router.get("/bookings/host", requireAuth, bookings.host);
router.patch("/bookings/:id/cancel", requireAuth, bookings.cancel);
router.delete("/bookings/clear-cancelled", requireAuth, bookings.clearCancelled); // pehle
router.delete("/bookings/:id", requireAuth, bookings.remove);                     // baad me
router.post("/payments/verify", requireAuth, validate(schemas.verifyPayment), payments.verify);

module.exports = router;