       IDENTIFICATION DIVISION.
       PROGRAM-ID. INTCALC.
      *> AI-modernized version: paragraphs extracted, names cleaned up.
       ENVIRONMENT DIVISION.
       INPUT-OUTPUT SECTION.
       FILE-CONTROL.
           SELECT IN-FILE ASSIGN TO "input.dat"
               ORGANIZATION IS LINE SEQUENTIAL.
           SELECT OUT-FILE ASSIGN TO "output.dat"
               ORGANIZATION IS LINE SEQUENTIAL.
       DATA DIVISION.
       FILE SECTION.
       FD  IN-FILE.
       01  IN-REC.
           05 IN-ACCT        PIC X(8).
           05 IN-BAL         PIC 9(7)V99.
           05 IN-RATE        PIC 9V9999.
       FD  OUT-FILE.
       01  OUT-REC           PIC X(19).
       WORKING-STORAGE SECTION.
       01  WS-EOF            PIC X VALUE "N".
       01  WS-INT            PIC 9(7)V99.
       01  WS-OUT.
           05 WS-OUT-ACCT    PIC X(8).
           05 FILLER         PIC X VALUE SPACE.
           05 WS-OUT-INT     PIC Z(6)9.99.
       PROCEDURE DIVISION.
       MAIN-PROCESS.
           OPEN INPUT IN-FILE OUTPUT OUT-FILE
           PERFORM UNTIL WS-EOF = "Y"
              READ IN-FILE
                 AT END MOVE "Y" TO WS-EOF
                 NOT AT END PERFORM CALC-INTEREST
              END-READ
           END-PERFORM
           CLOSE IN-FILE OUT-FILE
           STOP RUN.
       CALC-INTEREST.
           COMPUTE WS-INT ROUNDED = IN-BAL * IN-RATE / 12
           MOVE IN-ACCT TO WS-OUT-ACCT
           MOVE WS-INT  TO WS-OUT-INT
           WRITE OUT-REC FROM WS-OUT.
