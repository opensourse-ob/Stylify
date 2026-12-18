import OpenAI from "openai";

const openai = new OpenAI({
  maxRetries: 0,
  apiKey: process.env.OPENAI_API_KEY,
});

export default openai;
