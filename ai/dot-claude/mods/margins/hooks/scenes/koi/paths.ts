// Made by tools/koi/search.mjs: closed swim paths that keep the koi inside
// their margins and clear of each other at every moment. Do not edit by hand.

import type { SwimPath } from './pond.js'

export const DESKTOP_PATHS: { left: SwimPath[]; right: SwimPath[] } = {
  left: [
    {cx:85.736,cy:159.147,ax:52.249,ay:110.19,bx:8.154,by:6.652,px:1.277,py:2.907,turn:1,minutes:48,start:0.623},
    {cx:73.788,cy:236.444,ax:48.733,ay:67.134,bx:2.854,by:0.903,px:0.026,py:4.391,turn:1,minutes:24,start:0.917},
  ],
  right: [
    {cx:55.963,cy:97.311,ax:24.269,ay:28.752,bx:0.296,by:0.203,px:3.67,py:0.969,turn:1,minutes:60,start:0.57},
    {cx:73.944,cy:239.344,ax:39.027,ay:49.336,bx:3.475,by:0.087,px:5.666,py:3.659,turn:-1,minutes:30,start:0.019},
    {cx:81.421,cy:351.031,ax:36.72,ay:29.225,bx:2.147,by:1.184,px:2.173,py:4.526,turn:-1,minutes:20,start:0.744},
    {cx:79.278,cy:276.745,ax:57.181,ay:104.125,bx:0.366,by:0.081,px:3.877,py:5.571,turn:-1,minutes:60,start:0.412},
  ],
}

export const MOBILE_PATHS: { left: SwimPath[]; right: SwimPath[] } = {
  left: [
    {cx:53.242,cy:286.497,ax:37.419,ay:53.458,bx:3.329,by:1.199,px:3.634,py:2.515,turn:-1,minutes:48,start:0.842},
    {cx:56.514,cy:144.298,ax:32.836,ay:37.436,bx:0.231,by:0.199,px:6.234,py:3.002,turn:1,minutes:24,start:0.534},
    {cx:49.232,cy:418.704,ax:33.193,ay:35.006,bx:0.493,by:0.073,px:4.681,py:1.275,turn:1,minutes:48,start:0.963},
  ],
  right: [
    {cx:51.47,cy:254.269,ax:32.479,ay:56.754,bx:1.498,by:1.666,px:1.556,py:3.798,turn:-1,minutes:60,start:0.036},
    {cx:62.035,cy:125.009,ax:35.077,ay:45.216,bx:0.107,by:0.32,px:1.043,py:5.276,turn:1,minutes:30,start:0.041},
    {cx:59.309,cy:386.335,ax:29.709,ay:36.856,bx:1.935,by:0.056,px:5.547,py:3.076,turn:-1,minutes:20,start:0.21},
  ],
}
