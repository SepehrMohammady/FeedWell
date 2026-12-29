// Release builds write nothing with console.log. React Native turns every
// argument into text first, and the whole list of feeds and articles went
// through it several times at every start: that took time, and what someone
// reads has no place in the phone's log. Warnings and errors stay.
if (!__DEV__) console.log = () => {};
