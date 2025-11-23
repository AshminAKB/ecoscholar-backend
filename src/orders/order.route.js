const express = require('express');
const { createAOrder, getOrderByEmail, createRazorpayOrder, verifyRazorpayPayment, cancelOrder } = require('./order.controller');

const router = express.Router();

// Log all requests to this router
router.use((req, res, next) => {
    console.log('Order Route:', {
        method: req.method,
        path: req.path,
        url: req.url,
        params: req.params,
        body: req.body
    });
    next();
});

// create order endpoint
router.post("/", createAOrder);

// get orders by user email 
router.get("/email/:email", getOrderByEmail);

// cancel order - register both PATCH and PUT
router.route('/cancel/:orderId')
    .patch(cancelOrder)
    .put(cancelOrder);

// Razorpay endpoints
router.post("/razorpay", createRazorpayOrder);
router.post("/razorpay/verify", verifyRazorpayPayment);

// Log unmatched routes
router.use((req, res, next) => {
    console.log('Unmatched order route:', req.method, req.url);
    next();
});

module.exports = router;