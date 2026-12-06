import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 5050),
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  // In development, OTP codes are returned in API responses so the flow can be tested without SMS/email providers.
  showDevCodes: process.env.SHOW_DEV_CODES !== 'false',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  twilio: {
    sid: process.env.TWILIO_ACCOUNT_SID,
    token: process.env.TWILIO_AUTH_TOKEN,
    from: process.env.TWILIO_FROM,
  },
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM || 'Redrive <no-reply@redrive.ps>',
  },
};

// Business rules (taken from the design)
export const rules = {
  commissionRate: 0.10,
  responseHours: 3, // working hours the company has to answer; counted from opening time outside hours
  freeCancelHoursAfterAccept: 24, // free cancellation after acceptance...
  freeCancelMinHoursBeforePickup: 24, // ...but the free window never runs past this many hours before pick-up
  shortNoticeHours: 48, // pick-up closer than this to acceptance gets only the short grace below
  shortNoticeFreeHours: 1,
  // Charge after the free window, by time left to pick-up when cancelling (more than `days` days -> rate).
  cancelFeeTiers: [{ days: 14, rate: 0.10 }, { days: 7, rate: 0.25 }, { days: 2, rate: 0.50 }, { days: 0, rate: 0.75 }],
  checkoutLockMinutes: 30, // a car is held for one renter while they pay
  autoCompleteHours: 24, // an active rental completes on its own this long after the return time
  pickupReminderHours: 2,
  reminderAheadHours: 24, // advance reminders before pick-up and return (SR-05.2, SR-05.4)
  passwordSetupHours: 48, // lifetime of the set-password link sent to accounts made by the admin
  reviewDays: 14, // both sides can review a completed rental for this many days // second reminder when the car was not picked up yet
  termsVersion: '2026-12', // bump when the rental terms text changes

  maxFailedLogins: 5,
  lockMinutes: 15,
  otpMinutes: 5, // phone and email verification codes
  resetMinutes: 15, // password reset codes
  resendCooldownSeconds: 60, // wait between two codes on the same channel
  maxCodesPerHour: 5, // codes sent per channel per hour
  sessionHours: 24, // JWT lifetime

  rentalGapHours: 2, // free time kept between two rentals of the same car
  nearbyKm: 20, // radius of the "near me" search
};
