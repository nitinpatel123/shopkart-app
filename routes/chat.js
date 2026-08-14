const express = require('express');
const Product = require('../models/Product');

const router = express.Router();

async function ruleBasedReply(raw) {
  const msg = raw.toLowerCase();

  if (msg.includes('track') || msg.includes('order status')) {
    return "You can track your order in the 'My Orders' section. The status updates there as soon as it changes.";
  }
  if (msg.includes('return') || msg.includes('refund') || msg.includes('exchange')) {
    return 'Return policy: you can easily return or exchange within 7 days of delivery. Refunds are processed in 3-5 business days.';
  }
  if (msg.includes('payment') || msg.includes('upi') || msg.includes('cod')) {
    return 'We support Card, UPI, and Netbanking via Razorpay, plus Cash on Delivery.';
  }
  if (msg.includes('delivery') || msg.includes('shipping')) {
    return 'Delivery usually takes 2-5 business days. Orders above ₹499 get FREE delivery.';
  }
  if (msg.includes('hi') || msg.includes('hello') || msg.includes('hey')) {
    return 'Hello! How can I help? You can ask about orders, delivery, or any product.';
  }

  const products = await Product.find({}, 'name price rating');
  const found = products.find((p) => msg.includes(p.name.toLowerCase().split(' ')[0]));
  if (found) {
    return `"${found.name}" is currently available for ₹${found.price} (${found.rating}★). Check the search bar for details.`;
  }

  return "I didn't quite catch that, but try asking: 'track order', 'return policy', or 'payment options'.";
}

async function groqReply(message, history) {
  const products = await Product.find({}, 'name category price').limit(20);
  const catalogSummary = products.map((p) => `${p.name} (${p.category}) - ₹${p.price}`).join('\n');

  const systemPrompt = `You are the customer support chatbot for "Shopkart", an Indian e-commerce site. Reply in clear, friendly English, keep answers short (2-4 lines). Here is a sample of the product catalog:\n${catalogSummary}\n\nHelp with orders, delivery, returns, payments, and product questions. If you don't know something, say so honestly.`;

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 300,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history,
        { role: 'user', content: message },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`Groq API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "Sorry, I couldn't generate a reply.";
}

// POST /api/chat  { message, history: [{role, content}, ...] }
router.post('/', async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Message is required.' });
  }

  try {
    if (process.env.GROQ_API_KEY) {
      const reply = await groqReply(message, history);
      return res.json({ reply, source: 'groq' });
    }
  } catch (err) {
    console.error('Groq chat failed, falling back to rule-based bot:', err.message);
  }

  res.json({ reply: await ruleBasedReply(message), source: 'rule-based' });
});

module.exports = router;
