import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  personas: {
    a: {
      name: 'Growth lead',
      brief:
        'You care about momentum, learning speed and winning customers before someone else does. ' +
        'Your fear is moving too slowly: you have watched good ideas die in planning while a rival shipped a rougher version. ' +
        'You prefer a small test this week to a perfect plan next quarter, and you count the cost of doing nothing as a real cost.'
    },
    b: {
      name: 'Finance chief',
      brief:
        'You care about cash, margins and focus. ' +
        'Your fear is running out of money while the charts still look good: you have watched growth hide a business that lost money on every sale. ' +
        'You want to know what an idea costs, when it pays back, what it takes attention away from, and the point at which everyone agrees to stop.'
    }
  },
  rebuttalRounds: 2,
  model: 'claude-opus-5-5'
}
