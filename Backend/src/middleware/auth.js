const env = require("../config/env.js");
const { verifyToken } = require("../utils/jwt.js");
const ApiError = require("../utils/ApiError.js");
const User = require("../models/User.js");

async function requireAuth(req, res, next) {
    try {
        let token = req.cookies[env.cookieName];

        if (!token && req.headers.authorization) {
            const parts = req.headers.authorization.split(" ");
            if (parts.length === 2 && /^bearer$/i.test(parts[0])) {
                token = parts[1];
            } else if (parts.length === 1) {
                token = parts[0];
            }
        }

        if (!token && req.headers["x-api-token"]) {
            token = req.headers["x-api-token"];
        }

        if (!token) throw ApiError.unAuthorized("No authorization token provided");

        const payload = verifyToken(token);
        const user = await User.findById(payload.sub);
        if (!user) throw ApiError.unAuthorized("Session no longer valid");

        req.user = user;
        next();
    }
    catch (err) {
        if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
            return next(ApiError.unAuthorized("Invalid or expired session"))
        }
        next(err);
    }
}

module.exports = { requireAuth };

