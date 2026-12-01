const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/User');

passport.use(new LocalStrategy({ usernameField: 'email' }, async (email, password, done) => {
    try {
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) { return done(null, false, { message: 'Неправильний email або пароль.' }); }
        const isMatch = await user.comparePassword(password);
        if (!isMatch) { return done(null, false, { message: 'Неправильний email або пароль.' }); }
        return done(null, user);
    } catch (error) {
        return done(error);
    }
}));

passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: "/auth/google/callback",
    passReqToCallback: true
}, async (req, accessToken, refreshToken, profile, done) => {
    try {
        let user = await User.findOne({ googleId: profile.id });
        if (user) { return done(null, user); }

        const email = profile.emails?.[0]?.value;
        if (!email) { return done(null, false, { message: 'Не вдалося отримати email від Google.' }); }

        const normalizedEmail = email.toLowerCase();
        user = await User.findOne({ email: normalizedEmail });
        if (user) {
            user.googleId = profile.id;
            if (!user.profilePicture && profile.photos?.[0]?.value) {
                user.profilePicture = profile.photos[0].value;
            }
            await user.save();
            return done(null, user);
        }

        const newUser = new User({
            googleId: profile.id,
            email: normalizedEmail,
            name: profile.displayName || 'Google User',
            profilePicture: profile.photos?.[0]?.value
        });
        await newUser.save();
        return done(null, newUser);
    } catch (error) {
        return done(error, false);
    }
}));

passport.serializeUser((user, done) => { done(null, user.id); });
passport.deserializeUser(async (id, done) => {
    try {
        const user = await User.findById(id);
        done(null, user);
    } catch (error) {
        done(error, null);
    }
});

module.exports = passport;
