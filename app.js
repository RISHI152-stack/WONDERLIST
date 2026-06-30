const express=require("express");
if(process.env.NODE_ENV != "production"){
    require("dotenv").config();
}
const app = express();
const mongoose = require("mongoose");
const Listing = require("./models/listing.js");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate=require("ejs-mate");
const wrapAsync = require("./utils/wrapAsync.js");
const ExpressError = require("./utils/ExpressError.js");
const {listingSchema, reviewSchema} = require("./schema.js");
const Review = require("./models/review.js");
const session = require("express-session");
const {MongoStore} = require("connect-mongo");
const flash = require("connect-flash");
const passport=require("passport");
const LocalStratergy=require("passport-local").Strategy;
const User=require("./models/user.js");
const {isLoggedIn,saveRedirectUrl,isOwner,isReviewAuthor} = require("./middleware.js");
const multer = require("multer");
const {storage} = require("./cloudConfig.js");
const upload=multer({storage});
const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");
const mapToken = process.env.MAP_TOKEN;
const geocodingClient=mbxGeocoding({accessToken:mapToken});
   
const MONGO_URL="mongodb://127.0.0.1:27017/wonderlist";
// const dbUrl = process.env.ATLASDB_URL;

    main()
    .then(() => console.log('Connected!'))
    .catch((err) => console.log(err));
async function main(){
    await mongoose.connect(MONGO_URL);
}

app.set("view engine","ejs");
app.set("views",path.join(__dirname,"views"));
app.use(methodOverride("_method"));
app.use(express.urlencoded({extended:true}));
app.engine("ejs",ejsMate);
app.use(express.static(path.join(__dirname,"/public")));

const store = MongoStore.create({
    mongoUrl : MONGO_URL,
    crypto:{
        secret:process.env.SECRET,
    },
    touchAfter:24*3600,
});
store.on("error",(err) => {
    console.log("ERROR IN MONGO SESSION STORE",err);
}) 


const sessionOptions = {
    store,
    secret : process.env.SECRET,
    resave:false,
    saveUninitialized:true,
    cookie:{
        expires:Date.now()+7*24*60*60*1000,
        maxAge:7*24*60*60*1000,
        httpOnly:true,
    },
};
app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStratergy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());


app.use((req,res,next) => {
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    res.locals.currUser=req.user;
    next();
})

const validateListing = (req,res,next) => {
    let {error} = listingSchema.validate(req.body);
    if(error) {
        let errMsg = error.details.map((el) => el.message).join(",");
        throw new ExpressError(400,errMsg);
    } else {
        next();
    }
};

const validateReview = (req,res,next) => {
    let {error} = reviewSchema.validate(req.body);
    if(error) {
        let errMsg = error.details.map((el) => el.message).join(",");
        throw new ExpressError(400,errMsg);
    } else {
        next();
    }
};

app.get("/listings",wrapAsync(async (req,res) => {
    let allListings= await Listing.find({});
    res.render("listings/index.ejs",{allListings});
}));

app.get("/listings/destinations",wrapAsync(async(req,res)=>{
    let dest = req.query.destination;
    let AllListings = await Listing.find({location:dest});
    res.render("filters/Location.ejs",{AllListings});
}));
app.get("/listings/trending", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Trending"});
    res.render("filters/trending.ejs",{listings});
}));

app.get("/listings/iconic", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Iconic Cities"});
    res.render("filters/iconic.ejs",{listings});
}));

app.get("/listings/moutains", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Mountains"});
    res.render("filters/mountains.ejs",{listings});
}));

app.get("/listings/castles", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Castles"});
    res.render("filters/castles.ejs",{listings});
}));

app.get("/listings/pools", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Amazing Pools"});
    res.render("filters/pools.ejs",{listings});
}));

app.get("/listings/beach", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Beach"});
    res.render("filters/beach.ejs",{listings});
}));

app.get("/listings/nature", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Nature"});
    res.render("filters/nature.ejs",{listings});
}));

app.get("/listings/winter", wrapAsync(async(req,res) => {
    let listings = await Listing.find({category:"Winter"});
    res.render("filters/winter.ejs",{listings});
}));

app.get("/listings/new",isLoggedIn,(req,res) => {
    res.render("listings/new.ejs");
});

app.get("/listings/:id/edit",isLoggedIn,isOwner,wrapAsync(async (req,res) => {
    let {id} = req.params;
    const listing= await Listing.findById(id);
     if(!listing) {
        req.flash("error","Listing you requested For does not exist");
        return res.redirect("/listings");
    }
    let originalImageUrl=listing.image.url;
    originalImageUrl=originalImageUrl.replace("/upload","/upload/h_300/w_250");
    res.render("listings/edit.ejs",{listing,originalImageUrl});
}));


app.get("/listings/:id",wrapAsync(async (req,res) => {
    let {id} = req.params;
    const listing= await Listing.findById(id).populate({path:"reviews",populate:{path:"author"},}).populate("owner");
    if(!listing) {
        req.flash("error","Listing you requested For does not exist");
        return res.redirect("/listings");
    }
    res.render("listings/show.ejs",{listing});
}));

app.put("/listings/:id",isLoggedIn,isOwner,upload.single('listing[image]'),validateListing,wrapAsync(async (req,res) => {
    let {id}= req.params;
    let listing=await Listing.findByIdAndUpdate(id,{...req.body.listing});
    if(typeof req.file !== "undefined") {
        let url=req.file.path;
        let filename=req.file.filename;
        listing.image={url,filename};
        await listing.save();
    }
    req.flash("success","Listing Updated");
    res.redirect(`/listings/${id}`);
}));

app.post("/listings",isLoggedIn,upload.single('listing[image]'),validateListing,wrapAsync(async (req,res,next) => {
     let response = await geocodingClient.forwardGeocode({
        query:req.body.listing.location,
        limit:1,
    }).send();
    let url= req.file.path;
    let filename=req.file.filename;
    let newlisting = new Listing(req.body.listing);
    newlisting.owner=req.user._id;
    newlisting.image={url,filename};
    newlisting.geometry=response.body.features[0].geometry;
    newlisting.category=req.body.listing.category;
    await newlisting.save();
    req.flash("success","New Listing Created");
    res.redirect("/listings");
}));

app.delete("/listings/:id",isLoggedIn,isOwner,wrapAsync(async (req,res) => {
    let {id} = req.params;
    let delList = await Listing.findByIdAndDelete(id);
    console.log(delList);
    req.flash("success","Listing Deleted");
    res.redirect("/listings");
}));

app.post("/listings/:id/reviews",isLoggedIn,validateReview,wrapAsync(async(req,res) => {
    let listing = await Listing.findById(req.params.id);
    let newReview =new Review(req.body.review);
    newReview.author=req.user._id;
    listing.reviews.push(newReview);
    await newReview.save();
    await listing.save();
    req.flash("success","New Review Added");
    res.redirect(`/listings/${listing._id}`);
}));

app.delete("/listings/:id/reviews/:reviewId",isLoggedIn,isReviewAuthor,wrapAsync(async(req,res) => {
    let {id,reviewId} = req.params;
    await Listing.findByIdAndUpdate(id, { $pull : {reviews:reviewId}});
    await Review.findByIdAndDelete(reviewId);
    req.flash("success","Review Deleted");
    res.redirect(`/listings/${id}`);
}));

app.get("/signup",(req,res) => {
    res.render("users/signup.ejs");
});

app.post("/signup",wrapAsync(async(req,res)=> {
    try{
        let {username,email,password}= req.body;
        const newUser = new User({email,username});
        const registeredUser = await User.register(newUser,password);
        req.login(registeredUser,(err) => {
            if(err) {
                return next(err);
            }
            req.flash("success","Welcome to Wanderlist");
            res.redirect("/listings");
        });
    } catch(e){
        req.flash("error", e.message);
        res.redirect("/signup");
}
}));

app.get("/login",(req,res) => {
    res.render("users/login.ejs");
});

app.post("/login",saveRedirectUrl,passport.authenticate("local",{failureRedirect:"/login",failureFlash:true,}),async(req,res) => {
    req.flash("success","Welcome back to Wanderlist");
    let redirectUrl = res.locals.redirectUrl || "/listings";
    res.redirect(redirectUrl);
});

app.get("/logout",(req,res,next) => {
    req.logout((err) => {
        if(err){
            return next(err);
        }
        req.flash("success","you are logged out");
        res.redirect("/listings");
    });
});

app.use((req,res,next) => {
    next(new ExpressError(404,"Page not found!") );
});

app.use((err, req, res, next) => {
    let { statusCode = 500, message = "Something went wrong" } = err;
    res.status(statusCode).render("error.ejs", { message });
});
app.listen(8080,() =>{
    console.log("listening to port 8080");
});