export const CITIES = [
  { id: "delhi", name: "New Delhi", region: "Delhi NCR", country: "IN", lat: 28.6139, lng: 77.209, pm25: 118, pm10: 215, no2: 62, so2: 14, co: 1.9, o3: 38, temp: 24, tempAmp: 7, humidity: 58, wind: 7, pressure: 1011 },
  { id: "anand-vihar", name: "Anand Vihar", region: "Delhi NCR", country: "IN", lat: 28.6469, lng: 77.3164, pm25: 164, pm10: 285, no2: 84, so2: 18, co: 2.8, o3: 30, temp: 24, tempAmp: 7, humidity: 56, wind: 5, pressure: 1011 },
  { id: "dwarka", name: "Dwarka", region: "Delhi NCR", country: "IN", lat: 28.5921, lng: 77.046, pm25: 102, pm10: 188, no2: 55, so2: 12, co: 1.5, o3: 40, temp: 24, tempAmp: 7, humidity: 57, wind: 8, pressure: 1011 },
  { id: "noida", name: "Noida", region: "Delhi NCR", country: "IN", lat: 28.5355, lng: 77.391, pm25: 126, pm10: 232, no2: 60, so2: 15, co: 1.8, o3: 37, temp: 24, tempAmp: 7, humidity: 58, wind: 6, pressure: 1011 },
  { id: "gurugram", name: "Gurugram", region: "Delhi NCR", country: "IN", lat: 28.4595, lng: 77.0266, pm25: 96, pm10: 176, no2: 52, so2: 11, co: 1.4, o3: 42, temp: 25, tempAmp: 7, humidity: 55, wind: 8, pressure: 1010 },
  { id: "mumbai", name: "Mumbai", region: "Maharashtra", country: "IN", lat: 19.076, lng: 72.8777, pm25: 48, pm10: 96, no2: 34, so2: 9, co: 0.9, o3: 44, temp: 30, tempAmp: 3.5, humidity: 72, wind: 13, pressure: 1009 },
  { id: "pune", name: "Pune", region: "Maharashtra", country: "IN", lat: 18.5204, lng: 73.8567, pm25: 42, pm10: 84, no2: 28, so2: 8, co: 0.8, o3: 46, temp: 28, tempAmp: 6, humidity: 55, wind: 10, pressure: 1010 },
  { id: "bengaluru", name: "Bengaluru", region: "Karnataka", country: "IN", lat: 12.9716, lng: 77.5946, pm25: 28, pm10: 58, no2: 22, so2: 6, co: 0.6, o3: 40, temp: 26, tempAmp: 5, humidity: 62, wind: 11, pressure: 1012 },
  { id: "chennai", name: "Chennai", region: "Tamil Nadu", country: "IN", lat: 13.0827, lng: 80.2707, pm25: 36, pm10: 72, no2: 25, so2: 7, co: 0.7, o3: 42, temp: 31, tempAmp: 4, humidity: 74, wind: 14, pressure: 1008 },
  { id: "hyderabad", name: "Hyderabad", region: "Telangana", country: "IN", lat: 17.385, lng: 78.4867, pm25: 52, pm10: 104, no2: 32, so2: 9, co: 0.9, o3: 45, temp: 29, tempAmp: 6, humidity: 56, wind: 9, pressure: 1010 },
  { id: "kolkata", name: "Kolkata", region: "West Bengal", country: "IN", lat: 22.5726, lng: 88.3639, pm25: 86, pm10: 150, no2: 48, so2: 13, co: 1.3, o3: 35, temp: 28, tempAmp: 5, humidity: 70, wind: 7, pressure: 1010 },
  { id: "ahmedabad", name: "Ahmedabad", region: "Gujarat", country: "IN", lat: 23.0225, lng: 72.5714, pm25: 74, pm10: 138, no2: 44, so2: 16, co: 1.1, o3: 41, temp: 31, tempAmp: 8, humidity: 45, wind: 9, pressure: 1010 },
  { id: "jaipur", name: "Jaipur", region: "Rajasthan", country: "IN", lat: 26.9124, lng: 75.7873, pm25: 70, pm10: 150, no2: 38, so2: 12, co: 1.0, o3: 43, temp: 28, tempAmp: 8, humidity: 42, wind: 9, pressure: 1011 },
  { id: "lucknow", name: "Lucknow", region: "Uttar Pradesh", country: "IN", lat: 26.8467, lng: 80.9462, pm25: 108, pm10: 192, no2: 50, so2: 13, co: 1.6, o3: 36, temp: 25, tempAmp: 7, humidity: 62, wind: 6, pressure: 1011 },
  { id: "patna", name: "Patna", region: "Bihar", country: "IN", lat: 25.5941, lng: 85.1376, pm25: 112, pm10: 196, no2: 46, so2: 15, co: 1.5, o3: 34, temp: 26, tempAmp: 7, humidity: 64, wind: 6, pressure: 1010 },
  { id: "chandigarh", name: "Chandigarh", region: "Punjab / Haryana", country: "IN", lat: 30.7333, lng: 76.7794, pm25: 64, pm10: 122, no2: 34, so2: 9, co: 0.9, o3: 44, temp: 23, tempAmp: 8, humidity: 55, wind: 8, pressure: 1011 },
  { id: "shillong", name: "Shillong", region: "Meghalaya", country: "IN", lat: 25.5788, lng: 91.8933, pm25: 14, pm10: 30, no2: 9, so2: 3, co: 0.3, o3: 34, temp: 17, tempAmp: 4, humidity: 80, wind: 8, pressure: 1014 },
  { id: "singapore", name: "Singapore", region: "Singapore", country: "SG", lat: 1.3521, lng: 103.8198, pm25: 16, pm10: 32, no2: 15, so2: 4, co: 0.4, o3: 32, temp: 29, tempAmp: 3, humidity: 80, wind: 9, pressure: 1010 },
  { id: "london", name: "London", region: "United Kingdom", country: "GB", lat: 51.5072, lng: -0.1276, pm25: 11, pm10: 22, no2: 24, so2: 3, co: 0.3, o3: 48, temp: 11, tempAmp: 3, humidity: 76, wind: 15, pressure: 1016 },
];

export const COUNTRIES = { IN: "India", SG: "Singapore", GB: "United Kingdom" };

export const DEFAULT_CITY_ID = "delhi";

export const getCity = (id) => CITIES.find((c) => c.id === id) || CITIES[0];

export const groupedCities = () => {
  const groups = {};
  CITIES.forEach((c) => {
    const key = c.country === "IN" ? `India · ${c.region === "Delhi NCR" ? "Delhi NCR" : "Other cities"}` : "International";
    (groups[key] = groups[key] || []).push(c);
  });
  return groups;
};
