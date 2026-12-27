/** Lets the tests read the database's own .sql file as text. */
declare module '*?raw' {
  const text: string;
  export default text;
}
