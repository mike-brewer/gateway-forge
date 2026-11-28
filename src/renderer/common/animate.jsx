import { motion } from 'motion/react';
import { useMemo, forwardRef } from 'react';



const hiddenRow = { opacity: 0, y: 20 };
const visibleRow = { opacity: 1, y: 0 };


export const StaggerRow = forwardRef(({ children, staggerChildren, transition, style, className, ...props}, ref) => {


    const _style = useMemo(() => {
        return {
            display: 'flex',
            flexDirection: 'row',
            ...style,
        }
    }, [style]);


    return <motion.div 
        style={_style}
        className={className}
        initial={hiddenRow}
        animate={visibleRow}
        transition={{ staggerChildren: staggerChildren ?? 0.1, ...transition }}
        {...props}
    >
        {children}
    </motion.div>;
});



const hiddenCol = { opacity: 0, x: 20 };
const visibleCol = { opacity: 1, x: 0 };

export const StaggerColumn = forwardRef(({ children, staggerChildren, transition, initial, animate, exit, style, className, ...props}, ref) => {

    const _style = useMemo(() => {
        return {
            display: 'flex',
            flexDirection: 'column',
            ...style,
        }
    }, [style]);

    return <motion.div
        ref={ref}
        style={_style}
        className={className}
        initial={initial ?? hiddenCol}
        animate={animate ?? visibleCol}
        exit={exit}
        transition={{ staggerChildren: staggerChildren ?? 0.1, ...transition }}
        {...props}
    >
        {children}
    </motion.div>;
});



export const StaggerRowItem = forwardRef(({ children, initial, animate, exit, delay=0, duration=0.5, style, className, ...props}, ref) => {

    return <motion.div
        ref={ref}
        style={style}
        className={className}
        initial={initial || { opacity: 0, y: 20 }}
        animate={animate || { opacity: 1, y: 0 }}
        transition={{ delay, duration }}
        exit={exit || { opacity: 0, y: 20 }}
        {...props}
    >
        {children}
    </motion.div>;
});


export const StaggerColumnItem = forwardRef(({ children, initial, animate, exit, delay=0, duration=0.5, style, className, ...props}, ref) => {

    return <motion.div
        ref={ref}
        style={style}
        className={className}
        initial={initial || { opacity: 0, x: 20 }}
        animate={animate || { opacity: 1, x: 0 }}
        transition={{ delay, duration }}
        exit={exit || { opacity: 0, x: 20 }}
        {...props}
    >
        {children}
    </motion.div>;
});