const Order = require("./order.model");
const Razorpay = require('razorpay');
const crypto = require('crypto');
const mongoose = require('mongoose');

// Initialize Razorpay with proper error handling
let razorpay;
try {
  razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });
  console.log('Razorpay initialized successfully');
} catch (error) {
  console.error('Failed to initialize Razorpay:', error);
  razorpay = null;
}

const createAOrder = async (req, res) => {
  try {
    const newOrder =  await Order(req.body);
    const savedOrder = await newOrder.save();
    res.status(200).json(savedOrder);
  } catch (error) {
    console.error("Error creating order", error);
    res.status(500).json({ message: "Failed to create order" });
  }
};

const getOrderByEmail = async (req, res) => {
  try {
    const {email} = req.params;
    const orders = await Order.find({email}).sort({createdAt: -1});
    if(!orders) {
      return res.status(404).json({ message: "Order not found" });
    }
    res.status(200).json(orders);
  } catch (error) {
    console.error("Error fetching orders", error);
    res.status(500).json({ message: "Failed to fetch order" });
  }
}

const createRazorpayOrder = async (req, res) => {
  try {
    // Check if Razorpay is properly initialized
    if (!razorpay) {
      console.error('Razorpay not initialized');
      return res.status(500).json({
        error: {
          code: 'INITIALIZATION_ERROR',
          description: 'Payment service is not available'
        }
      });
    }

    const { totalPrice, ...orderData } = req.body;
    
    // Convert totalPrice to a number and ensure it's at least 1 rupee
    const amount = Math.round(parseFloat(totalPrice) * 100);
    
    if (amount < 100) { // Minimum amount is 100 paise (₹1)
      return res.status(400).json({
        error: {
          code: 'BAD_REQUEST_ERROR',
          description: 'Order amount must be at least ₹1'
        }
      });
    }

    console.log('Creating Razorpay order with amount:', amount);

    // Create Razorpay order
    const razorpayOrder = await razorpay.orders.create({
      amount: amount,
      currency: 'INR',
      receipt: `receipt_order_${new Date().getTime()}`,
      payment_capture: 1,
      notes: {
        customerName: orderData.name,
        customerEmail: orderData.email,
        customerPhone: orderData.phone,
        shippingAddress: `${orderData.address.address}, ${orderData.address.city}, ${orderData.address.state}, ${orderData.address.country}, ${orderData.address.zipcode}`
      }
    });

    console.log('Razorpay order created:', razorpayOrder.id);

    // Create order in our database
    const newOrder = await Order({
      ...orderData,
      totalPrice,
      paymentMethod: 'RAZORPAY',
      razorpayOrderId: razorpayOrder.id
    });
    const savedOrder = await newOrder.save();

    res.status(200).json({
      order: savedOrder,
      razorpayOrder: {
        id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency
      }
    });
  } catch (error) {
    console.error("Error creating Razorpay order:", error);
    
    // Check if it's a Razorpay API error
    if (error.statusCode) {
      return res.status(error.statusCode).json({ 
        error: error.error || {
          code: 'BAD_REQUEST_ERROR',
          description: error.error?.description || 'Failed to create Razorpay order'
        }
      });
    }
    
    // Generic error
    res.status(500).json({ 
      error: {
        code: 'SERVER_ERROR',
        description: 'Failed to create Razorpay order'
      }
    });
  }
};

const verifyRazorpayPayment = async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, signature } = req.body;
    
    // Verify signature
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    
    if (expectedSignature === signature) {
      // Update order status
      await Order.findOneAndUpdate(
        { razorpayOrderId },
        { 
          paymentStatus: 'COMPLETED',
          razorpayPaymentId
        }
      );
      
      res.status(200).json({ message: "Payment verified successfully" });
    } else {
      await Order.findOneAndUpdate(
        { razorpayOrderId },
        { paymentStatus: 'FAILED' }
      );
      res.status(400).json({ message: "Invalid signature" });
    }
  } catch (error) {
    console.error("Error verifying payment", error);
    res.status(500).json({ message: "Failed to verify payment" });
  }
};

const cancelOrder = async (req, res) => {
    console.log('Cancel order request received:', {
        params: req.params,
        body: req.body,
        method: req.method,
        path: req.path
    });

    try {
        const { orderId } = req.params;
        
        if (!orderId) {
            console.log('Order ID missing');
            return res.status(400).json({ message: "Order ID is required" });
        }

        // Validate MongoDB ID format
        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            console.log('Invalid order ID format:', orderId);
            return res.status(400).json({ message: "Invalid order ID format" });
        }

        // Find the order
        const order = await Order.findById(orderId);
        console.log('Found order:', order);

        if (!order) {
            console.log('Order not found for ID:', orderId);
            return res.status(404).json({ message: "Order not found" });
        }

        // Check if order is already cancelled
        if (order.orderStatus === 'CANCELLED') {
            console.log('Order already cancelled:', orderId);
            return res.status(400).json({ message: "Order is already cancelled" });
        }

        // Check if order can be cancelled
        if (order.orderStatus === 'DELIVERED') {
            console.log('Cannot cancel delivered order:', orderId);
            return res.status(400).json({ message: "Cannot cancel a delivered order" });
        }

        // Update order status
        order.orderStatus = 'CANCELLED';
        const updatedOrder = await order.save();
        console.log('Order cancelled successfully:', updatedOrder);

        return res.status(200).json({
            message: "Order cancelled successfully",
            order: updatedOrder
        });
    } catch (error) {
        console.error('Error in cancelOrder:', error);
        return res.status(500).json({
            message: "Failed to cancel order",
            error: error.message
        });
    }
};

module.exports = {
  createAOrder,
  getOrderByEmail,
  createRazorpayOrder,
  verifyRazorpayPayment,
  cancelOrder
};
