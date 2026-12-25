export function Campus() {
  return (
    <svg className="campus" viewBox="0 0 640 200" aria-hidden="true">
      <circle cx="513" cy="78" r="56" fill="#ffce50"/>
      <path fill="#fff" d="M150 75a23 23 0 0 1 24-21 32 32 0 0 1 62 6 19 19 0 0 1 24 15ZM520 53a14 14 0 0 1 16-13 24 24 0 0 1 46 3 14 14 0 0 1 17 10Z"/>
      <path d="M110 200Q260 85 383 131T640 89V200" fill="#8bd7bc"/>
      <path d="M0 200Q126 110 300 179T640 117V200" fill="#b0df70"/>
      <path d="M12 107C75 153 143 95 102 85S80 146 170 131Q231 121 270 65" fill="none" stroke="#4769bf" strokeWidth="2" strokeDasharray="5 6"/>
      <g stroke="#203563" strokeWidth="2" strokeLinejoin="round">
        <path fill="#fff" d="m246 40 78-21-37 57-8-21z"/>
        <path fill="#5188ff" d="m279 55 45-36-56 30-1 22z"/>
        <path fill="#2543b7" d="m267 71 15-8-3-8z"/>
      </g>
      <g fill="#298e79">
        <ellipse cx="329" cy="153" rx="18" ry="57"/>
        <ellipse cx="550" cy="147" rx="22" ry="60"/>
        <ellipse cx="596" cy="139" rx="27" ry="86" fill="#42b596"/>
        <ellipse cx="625" cy="157" rx="20" ry="63"/>
      </g>
      <path d="M329 200v-74m0 38-10-11m231 47v-87m0 51 12-17m34 53V86m0 50-14-17m14 37 17-24m12 68v-78" stroke="#18536b" strokeWidth="3" fill="none" strokeLinecap="round"/>
      <path fill="#ffefc9" d="M348 134h185v66H348z"/>
      <path fill="#ef664d" d="M337 139l20-30h168l19 30z"/>
      <path fill="#bd494a" d="M338 138h206v6H338z"/>
      {[359,381,487,509].map(x => (
        <g key={x} fill="#304882">
          <rect x={x} y="151" width="13" height="17" rx="2"/>
          <rect x={x} y="176" width="13" height="17" rx="2"/>
        </g>
      ))}
      <path d="M440 63V15" stroke="#264382" strokeWidth="3"/>
      <path d="M441 15q14 7 30 0v18q-16 7-30 0z" fill="#f56553"/>
      <path d="M405 200V90l35-30 35 30v110" fill="#ffc673"/>
      <path d="m394 91 46-44 46 44-7 7-39-36-39 36z" fill="#304882"/>
      <circle cx="440" cy="102" r="20" fill="#fff" stroke="#304882" strokeWidth="4"/>
      <path d="M440 90v12l9 5" fill="none" stroke="#304882" strokeWidth="3" strokeLinecap="round"/>
      <path d="M421 200v-32a19 19 0 0 1 38 0v32" fill="#304882"/>
      <path d="M440 200v-34m-19 0h38" stroke="#6b88ce" strokeWidth="3"/>
      <path d="M403 200h74m-69-7h64" stroke="#fff6db" strokeWidth="7"/>
      <path d="M161 200q46-43 100-16c-4-30 45-45 57-9q33-22 52 25ZM493 200q17-34 47-16c3-30 43-35 54-10q32-30 60 1v25Z" fill="#246c67"/>
      <path d="M90 200q80-34 159 0M546 200q44-32 96-14v14" fill="#51b280"/>
      <path d="M353 42q6-2 10 5 2-8 10-9m-38 24q6-2 10 5 2-8 10-9" stroke="#304882" strokeWidth="2.5" fill="none" strokeLinecap="round"/>
    </svg>
  );
}
