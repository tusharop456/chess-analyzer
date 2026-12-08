export interface EcoEntry {
  eco: string;
  name: string;
}

/**
 * Self-hosted ECO opening lookup keyed by normalized FEN (<pieces> <turn> <castling> <ep>).
 * Generated and verified via chessops (130 distinct opening positions).
 */
export const ECO_BY_NORMALIZED_FEN: Record<string, EcoEntry> = {
  "rnbqkbnr/pppppppp/8/8/1P6/8/P1PPPPPP/RNBQKBNR b KQkq -": {
    "eco": "A00",
    "name": "Polish Opening"
  },
  "rnbqkbnr/pppppppp/8/8/6P1/8/PPPPPP1P/RNBQKBNR b KQkq -": {
    "eco": "A00",
    "name": "Grob Opening"
  },
  "rnbqkbnr/pppppppp/8/8/8/1P6/P1PPPPPP/RNBQKBNR b KQkq -": {
    "eco": "A01",
    "name": "Nimzowitsch-Larsen Attack"
  },
  "rnbqkbnr/pppppppp/8/8/5P2/8/PPPPP1PP/RNBQKBNR b KQkq -": {
    "eco": "A02",
    "name": "Bird Opening"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/5P2/8/PPPPP1PP/RNBQKBNR w KQkq -": {
    "eco": "A03",
    "name": "Bird Opening: Dutch Variation"
  },
  "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -": {
    "eco": "A04",
    "name": "Zukertort Opening"
  },
  "rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -": {
    "eco": "A05",
    "name": "Zukertort Opening: Symmetrical"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -": {
    "eco": "A06",
    "name": "Reti Opening"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/8/5NP1/PPPPPP1P/RNBQKB1R b KQkq -": {
    "eco": "A07",
    "name": "King's Indian Attack"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/2P5/5N2/PP1PPPPP/RNBQKB1R b KQkq -": {
    "eco": "A09",
    "name": "Reti Opening: Advance Variation"
  },
  "rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq -": {
    "eco": "A10",
    "name": "English Opening"
  },
  "rnbqkbnr/pppp1ppp/4p3/8/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "eco": "A13",
    "name": "English Opening: Agincourt Defense"
  },
  "rnbqkb1r/pppppppp/5n2/8/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "eco": "A15",
    "name": "English Opening: Anglo-Indian Defense"
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq -": {
    "eco": "A16",
    "name": "English Opening: Anglo-Grunfeld"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "eco": "A20",
    "name": "English Opening: King's English"
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq -": {
    "eco": "A22",
    "name": "English Opening: Two Knights"
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/2P5/2N5/PP1PPPPP/R1BQKBNR w KQkq -": {
    "eco": "A25",
    "name": "English Opening: Closed"
  },
  "rnbqkbnr/pp1ppppp/8/2p5/2P5/8/PP1PPPPP/RNBQKBNR w KQkq -": {
    "eco": "A30",
    "name": "English Opening: Symmetrical"
  },
  "r1bqkbnr/pp1ppppp/2n5/2p5/2P5/2N2N2/PP1PPPPP/R1BQKB1R b KQkq -": {
    "eco": "A34",
    "name": "English Opening: Symmetrical, Three Knights"
  },
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -": {
    "eco": "A40",
    "name": "Queen's Pawn Game"
  },
  "rnbqkbnr/ppp1pppp/3p4/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "eco": "A41",
    "name": "Queen's Pawn: Modern Defense"
  },
  "rnbqkbnr/pp1ppppp/8/2p5/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "eco": "A43",
    "name": "Old Benoni Defense"
  },
  "rnbqkb1r/pppppppp/5n2/6B1/3P4/8/PPP1PPPP/RN1QKBNR b KQkq -": {
    "eco": "A45",
    "name": "Trompowsky Attack"
  },
  "rnbqkb1r/pppppppp/5n2/8/3P4/5N2/PPP1PPPP/RNBQKB1R b KQkq -": {
    "eco": "A46",
    "name": "Queen's Pawn: Torre / London Setup"
  },
  "rnbqkb1r/pppppp1p/5np1/8/3P1B2/5N2/PPP1PPPP/RN1QKB1R b KQkq -": {
    "eco": "A48",
    "name": "London System / East Indian"
  },
  "rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -": {
    "eco": "A50",
    "name": "Indian Defense"
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A52",
    "name": "Budapest Gambit"
  },
  "rnbqkb1r/ppp1pppp/3p1n2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A53",
    "name": "Old Indian Defense"
  },
  "rnbqkb1r/pp1ppppp/5n2/2p5/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A56",
    "name": "Benoni Defense"
  },
  "rnbqkb1r/p2ppppp/5n2/1ppP4/2P5/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A57",
    "name": "Benko Gambit"
  },
  "rnbqkb1r/pp1p1ppp/4pn2/2pP4/2P5/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A60",
    "name": "Modern Benoni"
  },
  "rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "eco": "A80",
    "name": "Dutch Defense"
  },
  "rnbqkbnr/pppp2pp/4p3/5p2/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "A84",
    "name": "Dutch Defense: Classical"
  },
  "rnbqk2r/ppppp1bp/5np1/5p2/2PP4/6P1/PP2PPBP/RNBQK1NR w KQkq -": {
    "eco": "A87",
    "name": "Dutch Defense: Leningrad"
  },
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": {
    "eco": "B00",
    "name": "King's Pawn Opening"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "B01",
    "name": "Scandinavian Defense"
  },
  "rnb1kbnr/ppp1pppp/8/q7/8/2N5/PPPP1PPP/R1BQKBNR w KQkq -": {
    "eco": "B01",
    "name": "Scandinavian Defense: Mieses-Kotroc"
  },
  "rnbqkb1r/pppppppp/5n2/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "B02",
    "name": "Alekhine Defense"
  },
  "rnbqkb1r/ppp1pppp/1n1p4/4P3/2PP1P2/8/PP4PP/RNBQKBNR b KQkq -": {
    "eco": "B03",
    "name": "Alekhine Defense: Four Pawns Attack"
  },
  "rnbqkbnr/pppppp1p/6p1/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "B06",
    "name": "Modern Defense"
  },
  "rnbqkb1r/ppp1pppp/3p1n2/8/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "eco": "B07",
    "name": "Pirc Defense"
  },
  "rnbqkb1r/ppp1pp1p/3p1np1/8/3PPP2/2N5/PPP3PP/R1BQKBNR b KQkq -": {
    "eco": "B09",
    "name": "Pirc Defense: Austrian Attack"
  },
  "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "B10",
    "name": "Caro-Kann Defense"
  },
  "rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "eco": "B12",
    "name": "Caro-Kann Defense: Advance Variation"
  },
  "rnbqkbnr/pp2pppp/8/3p4/3P4/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "eco": "B13",
    "name": "Caro-Kann Defense: Exchange Variation"
  },
  "rnbqkbnr/pp2pppp/8/3p4/2PP4/8/PP3PPP/RNBQKBNR b KQkq -": {
    "eco": "B14",
    "name": "Caro-Kann Defense: Panov Attack"
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq -": {
    "eco": "B15",
    "name": "Caro-Kann Defense: Main Line"
  },
  "rn1qkbnr/pp2pppp/2p5/5b2/3PN3/8/PPP2PPP/R1BQKBNR w KQkq -": {
    "eco": "B18",
    "name": "Caro-Kann Defense: Classical Variation"
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "B20",
    "name": "Sicilian Defense"
  },
  "rnbqkbnr/pp1ppppp/8/8/3pP3/2P5/PP3PPP/RNBQKBNR b KQkq -": {
    "eco": "B21",
    "name": "Sicilian Defense: Smith-Morra Gambit"
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq -": {
    "eco": "B22",
    "name": "Sicilian Defense: Alapin Variation"
  },
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq -": {
    "eco": "B23",
    "name": "Sicilian Defense: Closed"
  },
  "rnbqkbnr/pp1ppp1p/6p1/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "eco": "B27",
    "name": "Sicilian Defense: Hyperaccelerated Dragon"
  },
  "r1bqkbnr/pp1ppppp/2n5/1Bp5/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "B30",
    "name": "Sicilian Defense: Rossolimo Variation"
  },
  "r1bqkbnr/pp1ppppp/2n5/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "eco": "B32",
    "name": "Sicilian Defense: Open"
  },
  "r1bqkb1r/pp1p1ppp/2n2n2/4p3/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -": {
    "eco": "B33",
    "name": "Sicilian Defense: Sveshnikov Variation"
  },
  "r1bqkbnr/pp1ppp1p/2n3p1/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "eco": "B35",
    "name": "Sicilian Defense: Accelerated Dragon"
  },
  "rnbqkbnr/pp1p1ppp/4p3/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "eco": "B40",
    "name": "Sicilian Defense: French Variation"
  },
  "rnbqkbnr/1p1p1ppp/p3p3/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "eco": "B42",
    "name": "Sicilian Defense: Kan Variation"
  },
  "r1bqkbnr/pp1p1ppp/2n1p3/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "eco": "B44",
    "name": "Sicilian Defense: Taimanov Variation"
  },
  "rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "eco": "B50",
    "name": "Sicilian Defense: Modern Variations"
  },
  "rnbqkbnr/pp2pppp/3p4/1Bp5/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "B51",
    "name": "Sicilian Defense: Moscow Variation"
  },
  "rnbqkbnr/pp2pppp/3p4/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -": {
    "eco": "B54",
    "name": "Sicilian Defense: Open d6"
  },
  "r1bqkb1r/pp2pppp/2np1n2/6B1/3NP3/2N5/PPP2PPP/R2QKB1R b KQkq -": {
    "eco": "B60",
    "name": "Sicilian Defense: Richter-Rauzer"
  },
  "rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -": {
    "eco": "B70",
    "name": "Sicilian Defense: Dragon Variation"
  },
  "rnbqkb1r/pp3ppp/3ppn2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -": {
    "eco": "B80",
    "name": "Sicilian Defense: Scheveningen Variation"
  },
  "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq -": {
    "eco": "B90",
    "name": "Sicilian Defense: Najdorf Variation"
  },
  "rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "C00",
    "name": "French Defense"
  },
  "rnbqkbnr/ppp2ppp/8/3p4/3P4/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "eco": "C01",
    "name": "French Defense: Exchange Variation"
  },
  "rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq -": {
    "eco": "C02",
    "name": "French Defense: Advance Variation"
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPPN1PPP/R1BQKBNR b KQkq -": {
    "eco": "C03",
    "name": "French Defense: Tarrasch Variation"
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "eco": "C11",
    "name": "French Defense: Classical Variation"
  },
  "rnbqk1nr/ppp2ppp/4p3/3p4/1b1PP3/2N5/PPP2PPP/R1BQKBNR w KQkq -": {
    "eco": "C15",
    "name": "French Defense: Winawer Variation"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
    "eco": "C20",
    "name": "King's Pawn Game"
  },
  "rnbqkbnr/pppp1ppp/8/8/3pP3/8/PPP2PPP/RNBQKBNR w KQkq -": {
    "eco": "C21",
    "name": "Center Game"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq -": {
    "eco": "C23",
    "name": "Bishop's Opening"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq -": {
    "eco": "C25",
    "name": "Vienna Game"
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/4PP2/2N5/PPPP2PP/R1BQKBNR b KQkq -": {
    "eco": "C29",
    "name": "Vienna Gambit"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq -": {
    "eco": "C30",
    "name": "King's Gambit"
  },
  "rnbqkbnr/pppp1ppp/8/8/4Pp2/8/PPPP2PP/RNBQKBNR w KQkq -": {
    "eco": "C33",
    "name": "King's Gambit Accepted"
  },
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -": {
    "eco": "C40",
    "name": "King's Knight Opening"
  },
  "rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "eco": "C41",
    "name": "Philidor Defense"
  },
  "rn1qkbnr/ppp2ppp/3p4/4p3/3PP1b1/5N2/PPP2PPP/RNBQKB1R w KQkq -": {
    "eco": "C41",
    "name": "Philidor Defense: Morphy / Opera Line"
  },
  "rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": {
    "eco": "C42",
    "name": "Petrov's Defense"
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -": {
    "eco": "C44",
    "name": "Scotch Game"
  },
  "r1bqk1nr/pppp1ppp/2n5/2b5/3NP3/8/PPP2PPP/RNBQKB1R w KQkq -": {
    "eco": "C45",
    "name": "Scotch Game: Classical"
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq -": {
    "eco": "C46",
    "name": "Three Knights Opening"
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq -": {
    "eco": "C47",
    "name": "Four Knights Game"
  },
  "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "C50",
    "name": "Italian Game"
  },
  "r1bqk1nr/pppp1ppp/2n5/2b1p3/1PB1P3/5N2/P1PP1PPP/RNBQK2R b KQkq -": {
    "eco": "C51",
    "name": "Italian Game: Evans Gambit"
  },
  "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "eco": "C53",
    "name": "Italian Game: Giuoco Piano"
  },
  "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R b KQkq -": {
    "eco": "C54",
    "name": "Italian Game: Giuoco Pianissimo"
  },
  "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "eco": "C55",
    "name": "Italian Game: Two Knights Defense"
  },
  "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "C60",
    "name": "Ruy Lopez"
  },
  "r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq -": {
    "eco": "C65",
    "name": "Ruy Lopez: Berlin Defense"
  },
  "r1bqkbnr/1ppp1ppp/p1B5/4p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "C68",
    "name": "Ruy Lopez: Exchange Variation"
  },
  "r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R b KQkq -": {
    "eco": "C70",
    "name": "Ruy Lopez: Morphy Defense"
  },
  "r1bqkb1r/2pp1ppp/p1n2n2/1p2p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 w kq -": {
    "eco": "C78",
    "name": "Ruy Lopez: Archangel / Morphy"
  },
  "r1bqkb1r/1ppp1ppp/p1n5/4p3/B3n3/5N2/PPPP1PPP/RNBQ1RK1 w kq -": {
    "eco": "C80",
    "name": "Ruy Lopez: Open Variation"
  },
  "r1bqk2r/1pppbppp/p1n2n2/4p3/B3P3/5N2/PPPP1PPP/RNBQ1RK1 w kq -": {
    "eco": "C84",
    "name": "Ruy Lopez: Closed"
  },
  "r1bq1rk1/2p1bppp/p1n2n2/1p1pp3/4P3/1BP2N2/PP1P1PPP/RNBQR1K1 w - -": {
    "eco": "C89",
    "name": "Ruy Lopez: Marshall Attack"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": {
    "eco": "D00",
    "name": "Queen's Pawn Game: Symmetrical"
  },
  "rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/5N2/PPP1PPPP/RN1QKB1R b KQkq -": {
    "eco": "D02",
    "name": "London System"
  },
  "rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -": {
    "eco": "D06",
    "name": "Queen's Gambit"
  },
  "r1bqkbnr/ppp1pppp/2n5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "D07",
    "name": "Queen's Gambit Declined: Chigorin Defense"
  },
  "rnbqkbnr/ppp2ppp/8/3pp3/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "D08",
    "name": "Queen's Gambit Declined: Albin Countergambit"
  },
  "rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "D10",
    "name": "Slav Defense"
  },
  "rnbqkb1r/pp2pppp/2p2n2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R b KQkq -": {
    "eco": "D15",
    "name": "Slav Defense: Three Knights"
  },
  "rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "D20",
    "name": "Queen's Gambit Accepted"
  },
  "rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "D30",
    "name": "Queen's Gambit Declined"
  },
  "rnbqkb1r/ppp2ppp/5n2/3p4/3P4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "eco": "D35",
    "name": "Queen's Gambit Declined: Exchange Variation"
  },
  "rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R b KQkq -": {
    "eco": "D37",
    "name": "Queen's Gambit Declined: Three Knights"
  },
  "rnbqkb1r/pp3ppp/2p1pn2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq -": {
    "eco": "D43",
    "name": "Semi-Slav Defense"
  },
  "rnbqk2r/ppp1bppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR w KQkq -": {
    "eco": "D53",
    "name": "Queen's Gambit Declined: Orthodox"
  },
  "rnbqkb1r/ppp1pp1p/5np1/3p4/2PP4/6P1/PP2PP1P/RNBQKBNR w KQkq -": {
    "eco": "D70",
    "name": "Neo-Grunfeld Defense"
  },
  "rnbqkb1r/ppp1pp1p/5np1/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "eco": "D80",
    "name": "Grunfeld Defense"
  },
  "rnbqkb1r/ppp1pp1p/6p1/8/3PP3/2P5/P4PPP/R1BQKBNR b KQkq -": {
    "eco": "D85",
    "name": "Grunfeld Defense: Exchange Variation"
  },
  "rnbqkb1r/pppp1ppp/4pn2/8/2PP4/6P1/PP2PP1P/RNBQKBNR b KQkq -": {
    "eco": "E00",
    "name": "Catalan Opening"
  },
  "rnbqkb1r/ppp2ppp/4pn2/8/2pP4/6P1/PP2PPBP/RNBQK1NR w KQkq -": {
    "eco": "E04",
    "name": "Catalan Opening: Open"
  },
  "rnbqk2r/pppp1ppp/4pn2/8/1bPP4/5N2/PP2PPPP/RNBQKB1R w KQkq -": {
    "eco": "E11",
    "name": "Bogo-Indian Defense"
  },
  "rnbqkb1r/p1pp1ppp/1p2pn2/8/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq -": {
    "eco": "E12",
    "name": "Queen's Indian Defense"
  },
  "rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "eco": "E20",
    "name": "Nimzo-Indian Defense"
  },
  "rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PPQ1PPPP/R1B1KBNR b KQkq -": {
    "eco": "E32",
    "name": "Nimzo-Indian Defense: Classical"
  },
  "rnbq1rk1/pppp1ppp/4pn2/8/1bPP4/2N1P3/PP3PPP/R1BQKBNR w KQ -": {
    "eco": "E46",
    "name": "Nimzo-Indian Defense: Rubinstein"
  },
  "rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -": {
    "eco": "E60",
    "name": "King's Indian Defense"
  },
  "rnbqk2r/ppppppbp/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq -": {
    "eco": "E61",
    "name": "King's Indian Defense: Main Line"
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR w KQkq -": {
    "eco": "E70",
    "name": "King's Indian Defense: Classical"
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/2PPPP2/2N5/PP4PP/R1BQKBNR b KQkq -": {
    "eco": "E76",
    "name": "King's Indian Defense: Four Pawns Attack"
  },
  "rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N2P2/PP4PP/R1BQKBNR b KQkq -": {
    "eco": "E80",
    "name": "King's Indian Defense: Samisch Variation"
  },
  "rnbq1rk1/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP2BPPP/R1BQK2R b KQ -": {
    "eco": "E91",
    "name": "King's Indian Defense: Classical Main Line"
  }
};
