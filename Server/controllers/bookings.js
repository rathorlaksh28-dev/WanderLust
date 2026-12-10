const jwt = require("jsonwebtoken");
const Booking = require("../models/Booking");
const Listing = require("../models/Listing");
const ExpressError = require("../utils/ExpressError");
const getRazorpay = require("../utils/razorpay");
const { sendBookingCancelledEmails } = require("../utils/bookingEmail");
const { atIst, todayIst, DEFAULT_CHECK_IN } = require("../utils/stayTime");

const DAY = 24 * 60 * 60 * 1000;
const HOLD_MS = 15 * 60 * 1000; // payment ke liye 15 min
const MAX_ADVANCE_DAYS = 365;   // isse zyada aage ki booking nahi
const MAX_ACTIVE_HOLDS = 2;     // ek user ek saath itni hi unpaid holds rakh sakta hai
const toUtcDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Ye dates kisi aur booking se takra rahi hain? (confirmed ya chalti hui pending hold)
// overlap rule: newIn < oldOut  AND  newOut > oldIn
const findClash = (listingId, checkIn, checkOut, excludeBookingId) =>
  Booking.exists({
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    listing: listingId,
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn },
    $or: [{ status: "confirmed" }, { status: "pending", holdExpiresAt: { $gt: new Date() } }],
  });

// Calendar ke liye: is listing ki aage ki booked / hold dates (koi personal detail nahi)
module.exports.availability = async (req, res) => {
  const now = new Date();

  // Login user ki apni pending hold "booked" na dikhe (dobara Reserve karne pe server wo hold khud expire kar deta hai)
  let myId = null;
  try {
    myId = jwt.verify(req.cookies && req.cookies.token, process.env.JWT_SECRET).id;
  } catch {
    myId = null; // guest / expired token: koi baat nahi, public data hai
  }

  const ranges = await Booking.find({
    listing: req.params.listingId,
    checkOut: { $gt: now },
    $or: [
      { status: "confirmed" },
      { status: "pending", holdExpiresAt: { $gt: now }, ...(myId ? { guest: { $ne: myId } } : {}) },
    ],
  })
    .select("checkIn checkOut -_id")
    .sort("checkIn");
  res.json({ ranges });
};

module.exports.create = async (req, res) => {
  const { listingId } = req.params;
  const checkIn = toUtcDay(req.body.checkIn);
  const checkOut = toUtcDay(req.body.checkOut);
  const { guests } = req.body;

  // Google se aaye user ka phone nahi hota; host ko contact dene ke liye number zaroori hai
  if (!req.user.phone) throw new ExpressError(400, "Please add your mobile number in Profile before booking");

  if (checkIn < todayIst()) throw new ExpressError(400, "Check-in date cannot be in the past");
  if (checkOut <= checkIn) throw new ExpressError(400, "Check-out must be after check-in");
  const nights = Math.round((checkOut - checkIn) / DAY);
  if (nights > 30) throw new ExpressError(400, "Maximum stay is 30 nights");
  if ((checkIn - todayIst()) / DAY > MAX_ADVANCE_DAYS) throw new ExpressError(400, `You can book at most ${MAX_ADVANCE_DAYS} days in advance`);
const listing = await Listing.findById(listingId);
  if (!listing) throw new ExpressError(404, "Listing not found");
  if (listing.owner.equals(req.user._id)) throw new ExpressError(400, "You cannot book your own listing");
  if (guests > listing.maxGuests) throw new ExpressError(400, `This place allows maximum ${listing.maxGuests} guests`);

  // User ne pehle popup band kar diya tha? Uski apni purani pending hold hata do,
  // warna dobara try karne pe "dates not available" aata (apni hi hold se).
  await Booking.updateMany(
    { listing: listing._id, guest: req.user._id, status: "pending" },
    { status: "expired" }
  );

  // Bina paisa diye dates rokne wale spam se bachav: ek user ki max 2 active holds
  const activeHolds = await Booking.countDocuments({ guest: req.user._id, status: "pending", holdExpiresAt: { $gt: new Date() } });
  if (activeHolds >= MAX_ACTIVE_HOLDS) {
    throw new ExpressError(429, "You have unpaid bookings in progress. Complete or wait for them to expire (15 min).");
  }

  // 1st check: dates free hain?
  if (await findClash(listing._id, checkIn, checkOut)) throw new ExpressError(409, "These dates are not available");

  const totalAmount = nights * listing.price; // amount hamesha server calculate karta hai
  if (totalAmount < 1) throw new ExpressError(400, "Invalid booking amount");

  const booking = await Booking.create({
    listing: listing._id,
    guest: req.user._id,
    checkIn,
    checkOut,
    guests,
    nights,
    totalAmount,
    checkInTime: listing.checkInTime || "12:00",
    checkOutTime: listing.checkOutTime || "11:00",
    holdExpiresAt: new Date(Date.now() + HOLD_MS),
  });

  // 2nd check (race condition se bachav): do log ek saath check pass kar gaye ho sakte hain.
  // Insert ke BAAD dobara dekho ki mere alawa koi aur booking to nahi. Jo bhi baad me check karega use dusri booking dikhegi.
  if (await findClash(listing._id, checkIn, checkOut, booking._id)) {
    await booking.deleteOne();
    throw new ExpressError(409, "Someone else is booking these dates right now. Please try again.");
  }

  let order;
  try {
    order = await getRazorpay().orders.create({
      amount: Math.round(totalAmount * 100), // paise me
      currency: "INR",
      receipt: booking.id,
      notes: { bookingId: booking.id },
    });
  } catch (err) {
    console.log("Razorpay order failed:", err.message || err);
    await booking.deleteOne();
    throw new ExpressError(502, "Payment service unavailable. Please try again.");
  }

  booking.payment.orderId = order.id;
  await booking.save();

  res.status(201).json({
    booking,
    order: { id: order.id, amount: order.amount, currency: order.currency },
    keyId: process.env.RAZORPAY_KEY_ID,
    prefill: { name: req.user.username, email: req.user.email, contact: req.user.phone },
  });
};

// Host ka phone sirf CONFIRMED booking me dikhta hai
const hideHostPhone = (booking) => {
  const obj = booking.toObject();
  if (obj.status !== "confirmed" && obj.listing && obj.listing.owner) delete obj.listing.owner.phone;
  return obj;
};

module.exports.mine = async (req, res) => {
  const bookings = await Booking.find({ guest: req.user._id })
    .populate({
      path: "listing",
      select: "title image location country owner geometry",
      populate: { path: "owner", select: "username phone" },
    })
    .sort("-createdAt");
  res.json({ bookings: bookings.map(hideHostPhone) });
};

module.exports.host = async (req, res) => {
  const listingIds = await Listing.find({ owner: req.user._id }).distinct("_id");
  const bookings = await Booking.find({ listing: { $in: listingIds }, status: "confirmed" })
    .populate("listing", "title location")
    .populate("guest", "username phone email") // confirmed booking ke baad guest ka contact host ko
    .sort("-createdAt");

  const revenue = bookings.reduce((sum, b) => sum + b.totalAmount, 0);
  res.json({ bookings, stats: { totalBookings: bookings.length, revenue } });
};

module.exports.cancel = async (req, res) => {
  const booking = await Booking.findOne({ _id: req.params.id, guest: req.user._id });
  if (!booking) throw new ExpressError(404, "Booking not found");
  if (!["pending", "confirmed"].includes(booking.status)) throw new ExpressError(400, "This booking cannot be cancelled");
  // Check-in ka asli samay (IST): date + listing ka check-in time
  const checkInAt = atIst(booking.checkIn, booking.checkInTime || DEFAULT_CHECK_IN);
  if (checkInAt <= new Date()) throw new ExpressError(400, "Cannot cancel after check-in time");

  let refundAmount = 0;
  if (booking.status === "confirmed") {
    // Policy: check-in se 2+ din pehle = full refund, warna refund nahi
    const daysLeft = (checkInAt - new Date()) / DAY;
    refundAmount = daysLeft >= 2 ? booking.totalAmount : 0;

    if (refundAmount > 0 && booking.payment.paymentId) {
      try {
        const refund = await getRazorpay().payments.refund(booking.payment.paymentId, {
          amount: Math.round(refundAmount * 100),
        });
        booking.payment.refundId = refund.id;
        booking.payment.refundAmount = refundAmount;
      } catch (err) {
        console.log("Refund failed:", err.message || err);
        throw new ExpressError(502, "Refund failed. Please try again.");
      }
    }
  }
  const wasConfirmed = booking.status === "confirmed";
  booking.status = "cancelled";
  await booking.save();

  if (wasConfirmed) {
    sendBookingCancelledEmails(booking._id, refundAmount).catch(() => {});
  }

  res.json({ booking, refundAmount });
};
// Sirf cancelled / expired booking delete (apni hi)
module.exports.remove = async (req, res) => {
  const booking = await Booking.findOne({ _id: req.params.id, guest: req.user._id });
  if (!booking) throw new ExpressError(404, "Booking not found");
  if (!["cancelled", "expired"].includes(booking.status)) {
    throw new ExpressError(400, "Only cancelled or expired bookings can be deleted");
  }
  await booking.deleteOne();
  res.json({ message: "Booking deleted" });
};

module.exports.clearCancelled = async (req, res) => {
  const result = await Booking.deleteMany({
    guest: req.user._id,
    status: { $in: ["cancelled", "expired"] },
  });
  res.json({ message: "Cancelled bookings cleared", deleted: result.deletedCount });
};