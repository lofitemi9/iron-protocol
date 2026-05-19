export interface Quote {
  text: string
  author: string
}

export const quotes: Quote[] = [
  { text: "We are what we repeatedly do. Excellence, then, is not an act, but a habit.", author: "Aristotle" },
  { text: "The secret of your future is hidden in your daily routine.", author: "Mike Murdock" },
  { text: "Take care of your body. It's the only place you have to live.", author: "Jim Rohn" },
  { text: "Do not go where the path may lead. Go instead where there is no path and leave a trail.", author: "R.W. Emerson" },
  { text: "The man who moves a mountain begins by carrying away small stones.", author: "Confucius" },
  { text: "You have power over your mind, not outside events. Realize this, and you will find strength.", author: "Marcus Aurelius" },
  { text: "Waste no more time arguing about what a good man should be. Be one.", author: "Marcus Aurelius" },
  { text: "The impediment to action advances action. What stands in the way becomes the way.", author: "Marcus Aurelius" },
  { text: "Do not pray for an easy life, pray for the strength to endure a difficult one.", author: "Bruce Lee" },
  { text: "The cave you fear to enter holds the treasure you seek.", author: "Joseph Campbell" },
  { text: "Hard choices, easy life. Easy choices, hard life.", author: "Jerzy Gregorek" },
  { text: "Comfort is the enemy of achievement.", author: "Farrah Gray" },
  { text: "It does not matter how slowly you go as long as you do not stop.", author: "Confucius" },
  { text: "A man who masters himself can conquer the world.", author: "Ancient Proverb" },
  { text: "The only way out is through.", author: "Robert Frost" },
  { text: "Strength does not come from winning. Your struggles develop your strengths.", author: "Arnold Schwarzenegger" },
  { text: "Today I will do what others won't, so tomorrow I can accomplish what others can't.", author: "Jerry Rice" },
  { text: "The first wealth is health.", author: "Ralph Waldo Emerson" },
  { text: "A disciplined mind leads to happiness, and an undisciplined mind leads to suffering.", author: "Dalai Lama" },
  { text: "One day or day one. You decide.", author: "Paulo Coelho" },
  { text: "Be not afraid of discomfort. If you can't put yourself in a situation where you are uncomfortable, you will never grow.", author: "Jason Reynolds" },
  { text: "Motivation gets you going. Discipline keeps you growing.", author: "John C. Maxwell" },
  { text: "Small daily improvements over time lead to stunning results.", author: "Robin Sharma" },
  { text: "The quality of your life is determined by the quality of your habits.", author: "James Clear" },
  { text: "You don't rise to the level of your goals, you fall to the level of your systems.", author: "James Clear" },
  { text: "Every action you take is a vote for the type of person you wish to become.", author: "James Clear" },
  { text: "Courage is resistance to fear, mastery of fear — not absence of fear.", author: "Mark Twain" },
  { text: "The body achieves what the mind believes.", author: "Napoleon Hill" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },
  { text: "Pain is temporary. Quitting lasts forever.", author: "Lance Armstrong" },
  { text: "To enjoy good health, to bring true happiness to one's family, to bring peace to all — one must first discipline and control one's own mind.", author: "Buddha" },
  { text: "The only person you are destined to become is the person you decide to be.", author: "R.W. Emerson" },
  { text: "Act as if what you do makes a difference. It does.", author: "William James" },
  { text: "If you are going through hell, keep going.", author: "Winston Churchill" },
  { text: "The man who has no imagination has no wings.", author: "Muhammad Ali" },
  { text: "I hated every minute of training, but I said, 'Don't quit. Suffer now and live the rest of your life as a champion.'", author: "Muhammad Ali" },
  { text: "A year from now you may wish you had started today.", author: "Karen Lamb" },
  { text: "The secret to getting ahead is getting started.", author: "Mark Twain" },
  { text: "Do what is right, not what is easy.", author: "Roy T. Bennett" },
  { text: "Self-discipline is the magic power that makes you virtually unstoppable.", author: "Dan Kennedy" },
]

export const getDailyQuote = (): Quote => {
  const start = new Date(new Date().getFullYear(), 0, 0)
  const diff = new Date().getTime() - start.getTime()
  const dayOfYear = Math.floor(diff / 86400000)
  return quotes[dayOfYear % quotes.length]
}

export const futureMessages: string[] = [
  "Every rep you skip today is a gap in the man you're building. Show up — not for motivation, but for the contract you made with yourself.",
  "The version of you who achieved everything started exactly where you are now. He just kept going.",
  "Every dollar saved today is a brick in the foundation of your freedom. Build slowly. Build surely.",
  "Your future self is watching this moment. Make him proud — not impressed. Proud.",
  "The gym sessions you're skipping are not just missed workouts. They're missed chances to prove to yourself that you are the kind of man who shows up.",
  "Discipline isn't restriction. It's the highest form of self-respect.",
  "Stop waiting to feel ready. The discipline comes from doing it when you don't feel like it.",
  "Small consistency beats big bursts. The man who trains at 60% for 300 days destroys the man who trains at 100% for 30 days.",
  "Your habits are building the architecture of your future. What are you constructing today?",
  "The pain of discipline weighs ounces. The pain of regret weighs tonnes.",
  "Rest when you must. But do not confuse rest with retreat.",
  "Energy follows action. You don't wait to feel energized — you act, and energy follows.",
  "You are not behind. You are exactly where your choices have placed you. Make new choices.",
  "The man you want to become — what would he do right now, in this moment?",
]

export const getRandomFutureMessage = (): string => {
  const idx = Math.floor(Math.random() * futureMessages.length)
  return futureMessages[idx]
}
