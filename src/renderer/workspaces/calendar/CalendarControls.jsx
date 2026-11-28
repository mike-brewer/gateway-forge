import { lazy, Suspense } from "react";
import { Column } from "../../common/dom"
import { motion } from "motion/react";

const CalendarSettingsSection    = lazy(() => import("./controls/CalendarSettingsSection"));
const CalendarTimeSection        = lazy(() => import("./controls/CalendarTimeSection"));
const CalendarNamedYearsSection  = lazy(() => import("./controls/CalendarNamedYearsSection"));
const CalendarWeeksSection       = lazy(() => import("./controls/CalendarWeeksSection"));
const CalendarMonthsSection      = lazy(() => import("./controls/CalendarMonthsSection"));
const CalendarIntercalarySection = lazy(() => import("./controls/CalendarIntercalarySection"));
const CalendarCyclesSection      = lazy(() => import("./controls/CalendarCyclesSection"));
const CalendarSeasonsSection     = lazy(() => import("./controls/CalendarSeasonsSection"));
const CalendarErasSection        = lazy(() => import("./controls/CalendarErasSection"));

const SectionFallback = () => <div style={{ height: 40 }} />;

const sectionVariants = {
    hidden: { opacity: 0, y: 12 },
    visible: (i) => ({
        opacity: 1,
        y: 0,
        transition: { duration: 0.18, delay: i * 0.05 }
    })
};

export const CalendarControls = ({ calendar, layoutIndex, colors }) => {
    // Day Units
    // Months 
    // Weekdays


    return <Column style={{position: 'relative', fontSize: '0.9em', overflow: 'hidden auto', scrollbarWidth: 'thin', flexGrow: 1, width: 300, maxWidth: 300, minWidth: 300, background: colors?.bg1, borderTop: `2px solid ${colors?.bg}`}}>
    
        <motion.div custom={0} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarSettingsSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={1} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarTimeSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={2} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarNamedYearsSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={3} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarWeeksSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={4} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarMonthsSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={5} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarIntercalarySection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={6} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarCyclesSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={7} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarSeasonsSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <motion.div custom={8} initial="hidden" animate="visible" variants={sectionVariants}>
            <Suspense fallback={<SectionFallback />}><CalendarErasSection calendar={calendar} colors={colors} /></Suspense>
        </motion.div>

        <div style={{height: 200, flexShrink: 0}} />
    </Column>
};




